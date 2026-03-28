import { StateGraph, END, START } from '@langchain/langgraph';
import { runPortalAgent, type PortalAgentResult } from './portal-agent.js';
import { runAlertAgent, type AlertAgentResult } from './alert-agent.js';
import { runBriefAgent } from './brief-agent.js';
import { getActiveConnections, getHealthGraph } from '../db/queries.js';
import type { PortalId } from '@healthguard/health-graph';

// ── STATE ─────────────────────────────────────────────────────────────────────

interface OrchestratorState {
  userId: string;
  triggeredBy: 'manual' | 'scheduler' | 'new-connection';

  // Control flags
  syncPortals: boolean;
  checkAlerts: boolean;
  generateBriefs: boolean;

  // Results
  portalResults: PortalAgentResult[];
  alertResult: AlertAgentResult | null;
  briefsGenerated: string[];
  errors: string[];

  // Intermediate
  activePortalIds: PortalId[];
  appointmentsNeedingBriefs: string[];
}

type OrchestratorInput = Pick<OrchestratorState, 'userId' | 'triggeredBy'> &
  Partial<Pick<OrchestratorState, 'syncPortals' | 'checkAlerts' | 'generateBriefs'>>;

// ── NODES ─────────────────────────────────────────────────────────────────────

async function loadConnections(state: OrchestratorState): Promise<Record<string, unknown>> {
  const connections = await getActiveConnections(state.userId);
  return {
    activePortalIds: connections.map(c => c.portalId as PortalId),
  };
}

async function syncAllPortals(state: OrchestratorState): Promise<Record<string, unknown>> {
  if (!state.syncPortals || state.activePortalIds.length === 0) {
    return { portalResults: [] };
  }

  // Fan-out: sync all portals in parallel
  const results = await Promise.allSettled(
    state.activePortalIds.map(portalId =>
      runPortalAgent({ userId: state.userId, portalId })
    )
  );

  const portalResults: PortalAgentResult[] = [];
  const errors: string[] = [...state.errors];

  for (const result of results) {
    if (result.status === 'fulfilled') {
      portalResults.push(result.value);
    } else {
      errors.push(`Portal sync failed: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
    }
  }

  return { portalResults, errors };
}

async function checkForAlerts(state: OrchestratorState): Promise<Record<string, unknown>> {
  if (!state.checkAlerts) return { alertResult: null };

  const alertResult = await runAlertAgent(state.userId);
  return { alertResult };
}

async function findAppointmentsForBriefs(state: OrchestratorState): Promise<Record<string, unknown>> {
  if (!state.generateBriefs) return { appointmentsNeedingBriefs: [] };

  const now = new Date('2026-03-27');
  const cutoff = new Date(now.getTime() + 48 * 60 * 60 * 1000); // 48 hours ahead

  const appointmentEntries = await getHealthGraph(state.userId, 'Appointment');

  const upcoming = appointmentEntries.filter(entry => {
    const appt = entry.data as { start?: string; status?: string };
    if (appt.status !== 'booked') return false;
    if (!appt.start) return false;
    const apptDate = new Date(appt.start);
    return apptDate >= now && apptDate <= cutoff;
  });

  return { appointmentsNeedingBriefs: upcoming.map(e => e.fhirResourceId) };
}

async function generateBriefs(state: OrchestratorState): Promise<Record<string, unknown>> {
  if (state.appointmentsNeedingBriefs.length === 0) return { briefsGenerated: [] };

  const briefsGenerated: string[] = [];
  const errors = [...state.errors];

  for (const appointmentId of state.appointmentsNeedingBriefs) {
    try {
      const { briefId } = await runBriefAgent(state.userId, appointmentId);
      briefsGenerated.push(briefId);
    } catch (err) {
      errors.push(`Brief generation failed for ${appointmentId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { briefsGenerated, errors };
}

// ── ROUTING ────────────────────────────────────────────────────────────────────

function shouldSyncPortals(state: OrchestratorState): string {
  return state.syncPortals && state.activePortalIds.length > 0 ? 'syncAllPortals' : 'checkForAlerts';
}

function shouldCheckAlerts(state: OrchestratorState): string {
  return state.checkAlerts ? 'checkForAlerts' : 'findAppointmentsForBriefs';
}

function shouldGenerateBriefs(state: OrchestratorState): string {
  return state.generateBriefs ? 'findAppointmentsForBriefs' : END;
}

// ── GRAPH ─────────────────────────────────────────────────────────────────────
// Note: node names must not collide with state channel names

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- LangGraph's generic types
// don't infer node names through chained addNode calls; runtime behavior is correct.
const graph = new StateGraph<OrchestratorState>({
  channels: {
    userId: { value: (_a: string, b: string) => b, default: () => '' },
    triggeredBy: { value: (_a: OrchestratorState['triggeredBy'], b: OrchestratorState['triggeredBy']) => b, default: () => 'manual' as const },
    syncPortals: { value: (_a: boolean, b: boolean) => b, default: () => true },
    checkAlerts: { value: (_a: boolean, b: boolean) => b, default: () => true },
    generateBriefs: { value: (_a: boolean, b: boolean) => b, default: () => true },
    portalResults: { value: (_a: PortalAgentResult[], b: PortalAgentResult[]) => b, default: () => [] },
    alertResult: { value: (_a: AlertAgentResult | null, b: AlertAgentResult | null) => b, default: () => null },
    briefsGenerated: { value: (_a: string[], b: string[]) => b, default: () => [] },
    errors: { value: (_a: string[], b: string[]) => [..._a, ...b], default: () => [] },
    activePortalIds: { value: (_a: PortalId[], b: PortalId[]) => b, default: () => [] },
    appointmentsNeedingBriefs: { value: (_a: string[], b: string[]) => b, default: () => [] },
  },
// eslint-disable-next-line @typescript-eslint/no-explicit-any
}) as any;

graph.addNode('loadConnections', loadConnections);
graph.addNode('syncAllPortals', syncAllPortals);
graph.addNode('checkForAlerts', checkForAlerts);
graph.addNode('findAppointmentsForBriefs', findAppointmentsForBriefs);
graph.addNode('generateAllBriefs', generateBriefs);

graph.addEdge(START, 'loadConnections');
graph.addConditionalEdges('loadConnections', shouldSyncPortals, {
  syncAllPortals: 'syncAllPortals',
  checkForAlerts: 'checkForAlerts',
});
graph.addConditionalEdges('syncAllPortals', shouldCheckAlerts, {
  checkForAlerts: 'checkForAlerts',
  findAppointmentsForBriefs: 'findAppointmentsForBriefs',
});
graph.addConditionalEdges('checkForAlerts', shouldGenerateBriefs, {
  findAppointmentsForBriefs: 'findAppointmentsForBriefs',
  [END]: END,
});
graph.addEdge('findAppointmentsForBriefs', 'generateAllBriefs');
graph.addEdge('generateAllBriefs', END);

const compiledOrchestrator = graph.compile();

// ── PUBLIC API ─────────────────────────────────────────────────────────────────

export async function runOrchestrator(input: OrchestratorInput): Promise<OrchestratorState> {
  const initialState = {
    userId: input.userId,
    triggeredBy: input.triggeredBy,
    syncPortals: input.syncPortals ?? true,
    checkAlerts: input.checkAlerts ?? true,
    generateBriefs: input.generateBriefs ?? true,
    portalResults: [],
    alertResult: null,
    briefsGenerated: [],
    errors: [],
    activePortalIds: [],
    appointmentsNeedingBriefs: [],
  };

  const finalState = await compiledOrchestrator.invoke(initialState);
  return finalState as unknown as OrchestratorState;
}
