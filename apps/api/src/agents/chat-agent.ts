import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { google } from 'googleapis';
import { getAccessToken, withCalendar, withGmailRead } from '../auth/auth0-ai.js';
import {
  getHealthGraph,
  getAlerts,
  getUnresolvedConflicts,
  getActiveConnections,
  getPreVisitBriefs,
} from '../db/queries.js';
import { runOrchestrator } from './orchestrator.js';

const SYSTEM_PROMPT = `You are the HealthGuard AI Assistant — a friendly, knowledgeable health data co-pilot.

You help patients understand their unified health records by answering questions about their medications, conditions, lab results, immunizations, appointments, alerts, and more.

You can also access the user's Google Calendar to check appointment availability and Gmail to find health-related emails (lab results, appointment confirmations, prescription notifications).

Guidelines:
- Always use the available tools to look up real data before answering health-related questions.
- Present information clearly and concisely, using bullet points for lists.
- If a tool returns no data, let the user know and suggest connecting a health portal.
- Never fabricate medical data. Only relay what the tools return.
- You can help users understand medical terms but always recommend consulting their doctor for medical advice.
- When presenting alerts, emphasize severity (critical alerts first).
- For calendar and email tools, if the user hasn't connected their Google account, let them know they can do so from the Connections page.
- Be warm, empathetic, and professional.`;

/**
 * Build health data tools scoped to a specific user.
 */
function buildHealthTools(userId: string) {
  const queryHealthGraph = tool(
    async ({ resourceType }) => {
      const entries = await getHealthGraph(userId, resourceType || undefined);
      if (entries.length === 0) return `No ${resourceType ?? 'health'} records found. The user may need to connect a health portal first.`;
      return JSON.stringify(
        entries.map(e => ({
          type: e.resourceType,
          source: e.sourcePortal,
          data: e.data,
          updatedAt: e.updatedAt,
        })),
        null,
        2,
      );
    },
    {
      name: 'queryHealthGraph',
      description: 'Query the user\'s unified health graph. Optionally filter by FHIR resource type: MedicationRequest, Condition, Observation (labs/vitals), Immunization, Appointment, AllergyIntolerance.',
      schema: z.object({
        resourceType: z.string().optional().describe('FHIR resource type to filter by, e.g. "MedicationRequest", "Condition", "Observation"'),
      }),
    },
  );

  const listAlerts = tool(
    async () => {
      const alertList = await getAlerts(userId, true);
      if (alertList.length === 0) return 'No alerts found. All clear!';
      return JSON.stringify(
        alertList.map(a => ({
          id: a.id,
          type: a.type,
          severity: a.severity,
          title: a.payload.title,
          description: a.payload.description,
          acknowledged: !!a.acknowledgedAt,
        })),
        null,
        2,
      );
    },
    {
      name: 'listAlerts',
      description: 'List all health alerts for the user, including drug interactions, overdue screenings, lab trends, and vaccine gaps.',
      schema: z.object({}),
    },
  );

  const listConflicts = tool(
    async () => {
      const conflictList = await getUnresolvedConflicts(userId);
      if (conflictList.length === 0) return 'No unresolved data conflicts found.';
      return JSON.stringify(
        conflictList.map(c => ({
          id: c.id,
          resourceType: c.resourceType,
          field: c.field,
          sourceA: { portal: c.sourceAPortal, value: c.sourceAValue },
          sourceB: { portal: c.sourceBPortal, value: c.sourceBValue },
        })),
        null,
        2,
      );
    },
    {
      name: 'listConflicts',
      description: 'List unresolved data conflicts where different health portals report different values for the same field.',
      schema: z.object({}),
    },
  );

  const getConnectionStatus = tool(
    async () => {
      const connections = await getActiveConnections(userId);
      if (connections.length === 0) return 'No health portals connected. The user should visit the Connections page to link their health portals.';
      return JSON.stringify(
        connections.map(c => ({
          portal: c.portalId,
          status: c.status,
          lastSynced: c.lastSyncedAt,
          scopes: c.scopes,
        })),
        null,
        2,
      );
    },
    {
      name: 'getConnectionStatus',
      description: 'Check which health portals the user has connected and their sync status.',
      schema: z.object({}),
    },
  );

  const getPreVisitBriefsTool = tool(
    async () => {
      const briefs = await getPreVisitBriefs(userId);
      if (briefs.length === 0) return 'No pre-visit briefs found. Briefs are generated automatically before upcoming appointments.';
      return JSON.stringify(
        briefs.map(b => ({
          id: b.id,
          provider: b.providerName,
          specialty: b.specialty,
          appointmentDate: b.appointmentDate,
          questionsCount: b.geminiQuestions.length,
          hasPdf: !!b.gcsPdfPath,
        })),
        null,
        2,
      );
    },
    {
      name: 'getPreVisitBriefs',
      description: 'List the user\'s pre-visit briefs for upcoming doctor appointments, including AI-generated questions.',
      schema: z.object({}),
    },
  );

  const triggerSync = tool(
    async () => {
      runOrchestrator({ userId, triggeredBy: 'manual' }).catch(err =>
        console.error('[chat-agent] Background sync error:', err),
      );
      return 'Sync triggered! Your health data will be updated from all connected portals in the background. This may take a minute.';
    },
    {
      name: 'triggerSync',
      description: 'Trigger a background sync to pull the latest data from all connected health portals.',
      schema: z.object({}),
    },
  );

  return [queryHealthGraph, listAlerts, listConflicts, getConnectionStatus, getPreVisitBriefsTool, triggerSync];
}

/**
 * Google Calendar tool — uses googleapis + Token Vault access token.
 * Following auth0-assistant0 reference pattern.
 */
const getCalendarEventsTool = tool(
  async ({ date }) => {
    try {
      const accessToken = await getAccessToken();

      const calendar = google.calendar('v3');
      const auth = new google.auth.OAuth2();
      auth.setCredentials({ access_token: accessToken });

      const targetDate = new Date(date);
      const response = await calendar.events.list({
        auth,
        calendarId: 'primary',
        timeMin: new Date(targetDate.setHours(0, 0, 0, 0)).toISOString(),
        timeMax: new Date(targetDate.setHours(23, 59, 59, 999)).toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 20,
      });

      const events = response.data.items ?? [];
      if (events.length === 0) return `No calendar events found for ${date}.`;

      return JSON.stringify({
        date,
        eventsCount: events.length,
        events: events.map(e => ({
          summary: e.summary ?? 'No title',
          start: e.start?.dateTime ?? e.start?.date,
          end: e.end?.dateTime ?? e.end?.date,
          location: e.location,
          attendees: e.attendees?.map(a => ({
            email: a.email,
            name: a.displayName,
            status: a.responseStatus,
          })) ?? [],
        })),
      }, null, 2);
    } catch {
      return 'Google Calendar is not connected. Connect your Google account from the Connections page to enable calendar access.';
    }
  },
  {
    name: 'getCalendarEvents',
    description: "Get calendar events for a given date from the user's Google Calendar. Useful for checking doctor appointments, availability, and scheduling.",
    schema: z.object({
      date: z.string().describe('Date to check in ISO format, e.g. "2026-03-28"'),
    }),
  },
);

/**
 * Gmail search tool — uses googleapis + Token Vault access token.
 */
const searchGmailTool = tool(
  async ({ query, maxResults }) => {
    try {
      const accessToken = await getAccessToken();
      const limit = maxResults ?? 10;

      const gmail = google.gmail('v1');
      const auth = new google.auth.OAuth2();
      auth.setCredentials({ access_token: accessToken });

      const searchRes = await gmail.users.messages.list({
        auth,
        userId: 'me',
        q: query,
        maxResults: limit,
      });

      const messageIds = searchRes.data.messages ?? [];
      if (messageIds.length === 0) return `No emails found matching "${query}".`;

      // Fetch details for first 5
      const results = [];
      for (const { id } of messageIds.slice(0, 5)) {
        const msg = await gmail.users.messages.get({
          auth,
          userId: 'me',
          id: id!,
          format: 'metadata',
          metadataHeaders: ['Subject', 'From', 'Date'],
        });

        const getHeader = (name: string) =>
          msg.data.payload?.headers?.find(h => h.name === name)?.value;

        results.push({
          subject: getHeader('Subject'),
          from: getHeader('From'),
          date: getHeader('Date'),
          snippet: msg.data.snippet,
        });
      }

      return JSON.stringify({
        totalResults: messageIds.length,
        emails: results,
      }, null, 2);
    } catch {
      return 'Gmail is not connected. Connect your Google account from the Connections page to enable email search.';
    }
  },
  {
    name: 'searchGmail',
    description: 'Search the user\'s Gmail for health-related emails. Useful for finding lab results, appointment confirmations, prescription notifications, and doctor correspondence.',
    schema: z.object({
      query: z.string().describe('Gmail search query, e.g. "from:labcorp", "subject:appointment", "prescription refill"'),
      maxResults: z.number().optional().describe('Maximum results to return (default 10)'),
    }),
  },
);

/**
 * Create a ReAct agent scoped to a specific user.
 */
export function createChatAgent(userId: string) {
  const apiKey = process.env['GOOGLE_API_KEY'];
  if (!apiKey) {
    throw new Error(
      'GOOGLE_API_KEY is not set. Get a free key from https://aistudio.google.com/apikey and add it to .env',
    );
  }

  const llm = new ChatGoogleGenerativeAI({
    model: 'gemini-2.5-flash',
    apiKey,
    temperature: 0.3,
    maxOutputTokens: 2048,
  });

  const healthTools = buildHealthTools(userId);

  // Wrap Calendar and Gmail tools with Token Vault (following auth0-assistant0 pattern)
  const calendarTool = withCalendar(getCalendarEventsTool);
  const gmailTool = withGmailRead(searchGmailTool);

  const agent = createReactAgent({
    llm,
    tools: [...healthTools, calendarTool, gmailTool],
    messageModifier: SYSTEM_PROMPT,
  });

  return agent;
}
