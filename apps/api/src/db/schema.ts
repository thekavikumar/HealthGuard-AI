import { pgTable, uuid, text, boolean, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';

// ── USERS ────────────────────────────────────────────────────────────────────

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  auth0Sub: text('auth0_sub').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  auth0SubIdx: uniqueIndex('users_auth0_sub_idx').on(t.auth0Sub),
}));

// ── PORTAL CONNECTIONS ────────────────────────────────────────────────────────

export const portalConnections = pgTable('portal_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  portalId: text('portal_id').notNull(), // 'athenahealth' | 'cvs-pharmacy' | 'cigna' | 'google-fit'
  vaultConnectionId: text('vault_connection_id').notNull(), // Auth0 Token Vault connection ref
  scopes: jsonb('scopes').notNull().$type<string[]>(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  status: text('status').notNull().default('active'), // 'active' | 'revoked' | 'expired'
}, (t) => ({
  userPortalIdx: uniqueIndex('portal_connections_user_portal_idx').on(t.userId, t.portalId),
  userIdIdx: index('portal_connections_user_id_idx').on(t.userId),
}));

// ── HEALTH GRAPH ENTRIES ─────────────────────────────────────────────────────

export const healthGraphEntries = pgTable('health_graph_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  resourceType: text('resource_type').notNull(), // FHIR resource type
  sourcePortal: text('source_portal').notNull(), // which portal this came from
  fhirResourceId: text('fhir_resource_id').notNull(), // original FHIR resource ID
  data: jsonb('data').notNull(), // full FHIR resource JSON
  isCanonical: boolean('is_canonical').notNull().default(false), // user-resolved canonical version
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userResourceIdx: index('health_graph_user_resource_idx').on(t.userId, t.resourceType),
  userPortalIdx: index('health_graph_user_portal_idx').on(t.userId, t.sourcePortal),
  fhirIdIdx: uniqueIndex('health_graph_fhir_id_idx').on(t.userId, t.sourcePortal, t.fhirResourceId),
}));

// ── CONFLICTS ─────────────────────────────────────────────────────────────────

export const conflicts = pgTable('conflicts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  resourceType: text('resource_type').notNull(),
  field: text('field').notNull(), // e.g. 'dosage', 'allergyCode'
  sourceAPortal: text('source_a_portal').notNull(),
  sourceAValue: jsonb('source_a_value').notNull(),
  sourceBPortal: text('source_b_portal').notNull(),
  sourceBValue: jsonb('source_b_value').notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolution: jsonb('resolution').$type<{
    chosenPortal: string;
    chosenValue: unknown;
    resolvedBy: 'user' | 'agent';
  } | null>().default(null),
}, (t) => ({
  userUnresolvedIdx: index('conflicts_user_unresolved_idx').on(t.userId, t.resolvedAt),
}));

// ── ALERTS ───────────────────────────────────────────────────────────────────

export const alerts = pgTable('alerts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // 'drug-interaction' | 'overdue-screening' | 'lab-trend' | 'vaccine-gap'
  severity: text('severity').notNull(), // 'critical' | 'warning' | 'info'
  payload: jsonb('payload').notNull().$type<{
    title: string;
    description: string;
    affectedMedications?: string[];
    interactionDetail?: string;
    screeningType?: string;
    lastPerformed?: string;
    labName?: string;
    trend?: 'increasing' | 'decreasing';
    vaccineName?: string;
  }>(),
  acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
  stepUpRequired: boolean('step_up_required').notNull().default(false),
}, (t) => ({
  userActiveIdx: index('alerts_user_active_idx').on(t.userId, t.acknowledgedAt),
  userSeverityIdx: index('alerts_user_severity_idx').on(t.userId, t.severity),
}));

// ── PRE-VISIT BRIEFS ──────────────────────────────────────────────────────────

export const preVisitBriefs = pgTable('pre_visit_briefs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  appointmentId: text('appointment_id').notNull(), // FHIR Appointment resource ID
  appointmentDate: timestamp('appointment_date', { withTimezone: true }).notNull(),
  providerName: text('provider_name').notNull(),
  specialty: text('specialty').notNull(),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
  gcsPdfPath: text('gcs_pdf_path'), // GCS object path — null until PDF is generated
  geminiQuestions: jsonb('gemini_questions').notNull().$type<Array<{
    question: string;
    context: string;
  }>>(),
  healthSummary: text('health_summary').notNull(),
}, (t) => ({
  userAppointmentIdx: uniqueIndex('briefs_user_appointment_idx').on(t.userId, t.appointmentId),
  appointmentDateIdx: index('briefs_appointment_date_idx').on(t.appointmentDate),
}));

// ── DOCTOR SHARES ─────────────────────────────────────────────────────────────

export const doctorShares = pgTable('doctor_shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  shareToken: text('share_token').notNull().unique(),
  scopes: jsonb('scopes').notNull().$type<Array<'medications' | 'conditions' | 'labs' | 'immunizations' | 'appointments'>>(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }),
}, (t) => ({
  shareTokenIdx: uniqueIndex('doctor_shares_token_idx').on(t.shareToken),
  userIdx: index('doctor_shares_user_idx').on(t.userId),
}));

// ── AUDIT LOG ─────────────────────────────────────────────────────────────────

export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  actor: text('actor').notNull(), // agent name or 'user'
  action: text('action').notNull(), // e.g. 'SYNC_PORTAL', 'GENERATE_BRIEF', 'ACKNOWLEDGE_ALERT'
  resource: text('resource').notNull(), // resource type affected
  portal: text('portal'), // which portal, if applicable
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userCreatedIdx: index('audit_log_user_created_idx').on(t.userId, t.createdAt),
  actorIdx: index('audit_log_actor_idx').on(t.actor),
}));

// ── CONVERSATIONS ────────────────────────────────────────────────────────────

export const conversations = pgTable('conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default('New conversation'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index('conversations_user_idx').on(t.userId),
  updatedAtIdx: index('conversations_updated_at_idx').on(t.updatedAt),
}));

// ── MESSAGES ─────────────────────────────────────────────────────────────────

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // 'user' | 'assistant' | 'tool'
  content: text('content').notNull(),
  toolName: text('tool_name'),
  toolArgs: jsonb('tool_args').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  conversationIdx: index('messages_conversation_idx').on(t.conversationId),
  createdAtIdx: index('messages_created_at_idx').on(t.createdAt),
}));

// ── INFERRED TYPES ────────────────────────────────────────────────────────────
// Use these for type-safe DB operations throughout the codebase

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type PortalConnection = typeof portalConnections.$inferSelect;
export type NewPortalConnection = typeof portalConnections.$inferInsert;

export type HealthGraphEntry = typeof healthGraphEntries.$inferSelect;
export type NewHealthGraphEntry = typeof healthGraphEntries.$inferInsert;

export type Conflict = typeof conflicts.$inferSelect;
export type NewConflict = typeof conflicts.$inferInsert;

export type Alert = typeof alerts.$inferSelect;
export type NewAlert = typeof alerts.$inferInsert;

export type PreVisitBrief = typeof preVisitBriefs.$inferSelect;
export type NewPreVisitBrief = typeof preVisitBriefs.$inferInsert;

export type DoctorShare = typeof doctorShares.$inferSelect;
export type NewDoctorShare = typeof doctorShares.$inferInsert;

export type AuditLogEntry = typeof auditLog.$inferSelect;
export type NewAuditLogEntry = typeof auditLog.$inferInsert;

export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;

export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
