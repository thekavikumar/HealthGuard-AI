import { eq, isNull, desc, and, gte } from 'drizzle-orm';
import { db } from './index.js';
import {
  users, portalConnections, healthGraphEntries, conflicts,
  alerts, preVisitBriefs, doctorShares, auditLog,
  conversations, messages,
  type NewUser, type NewPortalConnection, type NewHealthGraphEntry,
  type NewConflict, type NewAlert, type NewPreVisitBrief,
  type NewDoctorShare, type NewAuditLogEntry,
  type NewConversation, type NewMessage,
} from './schema.js';

// ── USERS ─────────────────────────────────────────────────────────────────────

export async function findOrCreateUser(auth0Sub: string, email: string) {
  const [user] = await db
    .insert(users)
    .values({ auth0Sub, email })
    .onConflictDoUpdate({ target: users.auth0Sub, set: { email } })
    .returning();
  return user!;
}

export async function getUserByAuth0Sub(auth0Sub: string) {
  const [user] = await db.select().from(users).where(eq(users.auth0Sub, auth0Sub)).limit(1);
  return user ?? null;
}

// ── PORTAL CONNECTIONS ────────────────────────────────────────────────────────

export async function getActiveConnections(userId: string) {
  return db
    .select()
    .from(portalConnections)
    .where(and(eq(portalConnections.userId, userId), eq(portalConnections.status, 'active')));
}

export async function upsertPortalConnection(data: NewPortalConnection) {
  const [result] = await db
    .insert(portalConnections)
    .values(data)
    .onConflictDoUpdate({
      target: [portalConnections.userId, portalConnections.portalId],
      set: {
        vaultConnectionId: data.vaultConnectionId,
        scopes: data.scopes,
        status: 'active',
        lastSyncedAt: data.lastSyncedAt,
      },
    })
    .returning();
  return result!;
}

export async function revokePortalConnection(userId: string, portalId: string) {
  await db
    .update(portalConnections)
    .set({ status: 'revoked' })
    .where(and(eq(portalConnections.userId, userId), eq(portalConnections.portalId, portalId)));
}

export async function updateLastSynced(userId: string, portalId: string) {
  await db
    .update(portalConnections)
    .set({ lastSyncedAt: new Date() })
    .where(and(eq(portalConnections.userId, userId), eq(portalConnections.portalId, portalId)));
}

// ── HEALTH GRAPH ──────────────────────────────────────────────────────────────

export async function upsertHealthGraphEntry(data: NewHealthGraphEntry) {
  const [result] = await db
    .insert(healthGraphEntries)
    .values(data)
    .onConflictDoUpdate({
      target: [healthGraphEntries.userId, healthGraphEntries.sourcePortal, healthGraphEntries.fhirResourceId],
      set: {
        data: data.data,
        updatedAt: new Date(),
      },
    })
    .returning();
  return result!;
}

export async function getHealthGraph(userId: string, resourceType?: string) {
  const conditions = [eq(healthGraphEntries.userId, userId)];
  if (resourceType) {
    conditions.push(eq(healthGraphEntries.resourceType, resourceType));
  }
  return db
    .select()
    .from(healthGraphEntries)
    .where(and(...conditions))
    .orderBy(desc(healthGraphEntries.updatedAt));
}

// ── CONFLICTS ─────────────────────────────────────────────────────────────────

export async function createConflict(data: NewConflict) {
  const [result] = await db.insert(conflicts).values(data).returning();
  return result!;
}

export async function getUnresolvedConflicts(userId: string) {
  return db
    .select()
    .from(conflicts)
    .where(and(eq(conflicts.userId, userId), isNull(conflicts.resolvedAt)))
    .orderBy(desc(conflicts.id));
}

export async function resolveConflict(
  conflictId: string,
  userId: string,
  chosenPortal: string,
  chosenValue: unknown,
) {
  const [result] = await db
    .update(conflicts)
    .set({
      resolvedAt: new Date(),
      resolution: { chosenPortal, chosenValue, resolvedBy: 'user' },
    })
    .where(and(eq(conflicts.id, conflictId), eq(conflicts.userId, userId)))
    .returning();
  return result ?? null;
}

// ── ALERTS ───────────────────────────────────────────────────────────────────

export async function createAlert(data: NewAlert) {
  const [result] = await db.insert(alerts).values(data).returning();
  return result!;
}

export async function getAlerts(userId: string, includeAcknowledged = false) {
  const conditions = [eq(alerts.userId, userId)];
  if (!includeAcknowledged) {
    conditions.push(isNull(alerts.acknowledgedAt));
  }
  return db
    .select()
    .from(alerts)
    .where(and(...conditions))
    .orderBy(desc(alerts.id));
}

export async function acknowledgeAlert(alertId: string, userId: string) {
  const [result] = await db
    .update(alerts)
    .set({ acknowledgedAt: new Date() })
    .where(and(eq(alerts.id, alertId), eq(alerts.userId, userId)))
    .returning();
  return result ?? null;
}

// ── PRE-VISIT BRIEFS ──────────────────────────────────────────────────────────

export async function createPreVisitBrief(data: NewPreVisitBrief) {
  const [result] = await db.insert(preVisitBriefs).values(data).returning();
  return result!;
}

export async function getPreVisitBriefs(userId: string) {
  return db
    .select()
    .from(preVisitBriefs)
    .where(eq(preVisitBriefs.userId, userId))
    .orderBy(desc(preVisitBriefs.appointmentDate));
}

export async function getPreVisitBrief(briefId: string, userId: string) {
  const [brief] = await db
    .select()
    .from(preVisitBriefs)
    .where(and(eq(preVisitBriefs.id, briefId), eq(preVisitBriefs.userId, userId)))
    .limit(1);
  return brief ?? null;
}

export async function updateBriefPdfPath(briefId: string, gcsPdfPath: string) {
  await db.update(preVisitBriefs).set({ gcsPdfPath }).where(eq(preVisitBriefs.id, briefId));
}

export async function getUpcomingBrieflessAppointments(hoursAhead: number) {
  const cutoff = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  return db
    .select()
    .from(preVisitBriefs)
    .where(and(gte(preVisitBriefs.appointmentDate, new Date()), isNull(preVisitBriefs.gcsPdfPath)));
}

// ── DOCTOR SHARES ─────────────────────────────────────────────────────────────

export async function createDoctorShare(data: NewDoctorShare) {
  const [result] = await db.insert(doctorShares).values(data).returning();
  return result!;
}

export async function getDoctorShare(shareToken: string) {
  const [share] = await db
    .select()
    .from(doctorShares)
    .where(eq(doctorShares.shareToken, shareToken))
    .limit(1);
  return share ?? null;
}

export async function revokeDoctorShare(shareToken: string, userId: string) {
  const [result] = await db
    .update(doctorShares)
    .set({ revokedAt: new Date() })
    .where(and(eq(doctorShares.shareToken, shareToken), eq(doctorShares.userId, userId)))
    .returning();
  return result ?? null;
}

export async function touchDoctorShareAccess(shareToken: string) {
  await db
    .update(doctorShares)
    .set({ lastAccessedAt: new Date() })
    .where(eq(doctorShares.shareToken, shareToken));
}

export async function getDoctorShares(userId: string) {
  return db
    .select()
    .from(doctorShares)
    .where(eq(doctorShares.userId, userId))
    .orderBy(desc(doctorShares.createdAt));
}

// ── AUDIT LOG ─────────────────────────────────────────────────────────────────

export async function logAuditEvent(data: NewAuditLogEntry) {
  await db.insert(auditLog).values(data);
}

export async function getAuditLog(userId: string, limit = 50) {
  return db
    .select()
    .from(auditLog)
    .where(eq(auditLog.userId, userId))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit);
}

// ── CONVERSATIONS ────────────────────────────────────────────────────────────

export async function createConversation(data: NewConversation) {
  const [result] = await db.insert(conversations).values(data).returning();
  return result!;
}

export async function getConversations(userId: string) {
  return db
    .select()
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt));
}

export async function getConversation(conversationId: string, userId: string) {
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .limit(1);
  return conv ?? null;
}

export async function updateConversationTitle(conversationId: string, title: string) {
  await db
    .update(conversations)
    .set({ title, updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));
}

// ── MESSAGES ─────────────────────────────────────────────────────────────────

export async function createMessage(data: NewMessage) {
  const [result] = await db.insert(messages).values(data).returning();
  // Touch conversation updatedAt
  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, data.conversationId));
  return result!;
}

export async function getMessages(conversationId: string) {
  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.createdAt);
}
