const API_BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> ?? {}),
  };
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export type PortalId = 'athenahealth' | 'cvs-pharmacy' | 'cigna' | 'google-fit';

export interface PortalConnection {
  id: string;
  portalId: PortalId;
  status: string;
  scopes: string[];
  lastSyncedAt: string | null;
  lastAccessedAt: string | null;
  vaultStatus: string;
}

export interface Conflict {
  id: string;
  resourceType: string;
  field: string;
  sourceAPortal: string;
  sourceAValue: { medicationName?: string; dose?: string };
  sourceBPortal: string;
  sourceBValue: { medicationName?: string; dose?: string };
  resolvedAt: string | null;
}

export interface Alert {
  id: string;
  type: 'drug-interaction' | 'overdue-screening' | 'lab-trend' | 'vaccine-gap';
  severity: 'critical' | 'warning' | 'info';
  payload: {
    title: string;
    description: string;
    affectedMedications?: string[];
    interactionDetail?: string;
    screeningType?: string;
    lastPerformed?: string;
    labName?: string;
    trend?: string;
    vaccineName?: string;
  };
  acknowledgedAt: string | null;
  stepUpRequired: boolean;
}

export interface PreVisitBrief {
  id: string;
  appointmentDate: string;
  providerName: string;
  specialty: string;
  generatedAt: string;
  gcsPdfPath: string | null;
  geminiQuestions: Array<{ question: string; context: string }>;
  healthSummary: string;
}

export interface DoctorShare {
  id: string;
  shareToken: string;
  scopes: string[];
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  lastAccessedAt: string | null;
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  resource: string;
  portal: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

// API methods
export const api = {
  connections: {
    list: (token: string) =>
      apiRequest<{ connections: PortalConnection[] }>('/api/connections', {}, token),
    revoke: (token: string, portalId: string) =>
      apiRequest<{ success: boolean }>(`/api/connections/${portalId}`, { method: 'DELETE' }, token),
    init: (token: string, portalId: string) =>
      apiRequest<{ authorizationUrl: string }>(`/api/connections/${portalId}/init`, { method: 'POST' }, token),
  },
  healthGraph: {
    conflicts: (token: string) =>
      apiRequest<{ conflicts: Conflict[] }>('/api/health-graph/conflicts', {}, token),
    resolveConflict: (token: string, id: string, chosenPortal: string, chosenValue: unknown) =>
      apiRequest<{ success: boolean }>(`/api/health-graph/conflicts/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ chosenPortal, chosenValue }),
      }, token),
  },
  alerts: {
    list: (token: string) =>
      apiRequest<{ alerts: Alert[] }>('/api/alerts', {}, token),
    acknowledge: (token: string, id: string) =>
      apiRequest<{ success: boolean }>(`/api/alerts/${id}/acknowledge`, { method: 'POST' }, token),
  },
  briefs: {
    list: (token: string) =>
      apiRequest<{ briefs: PreVisitBrief[] }>('/api/briefs', {}, token),
    get: (token: string, id: string) =>
      apiRequest<{ brief: PreVisitBrief }>(`/api/briefs/${id}`, {}, token),
    getPdfUrl: (token: string, id: string) =>
      apiRequest<{ url: string }>(`/api/briefs/${id}/pdf`, {}, token),
  },
  share: {
    list: (token: string) =>
      apiRequest<{ shares: DoctorShare[] }>('/api/share', {}, token),
    create: (token: string, scopes: string[], expiryHours: number) =>
      apiRequest<{ share: DoctorShare; shareUrl: string }>('/api/share', {
        method: 'POST',
        body: JSON.stringify({ scopes, expiryHours }),
      }, token),
    revoke: (token: string, shareToken: string) =>
      apiRequest<{ success: boolean }>(`/api/share/${shareToken}`, { method: 'DELETE' }, token),
    getPublic: (shareToken: string) =>
      apiRequest<Record<string, unknown>>(`/api/share/${shareToken}`),
  },
  auditLog: {
    list: (token: string) =>
      apiRequest<{ entries: AuditEntry[] }>('/api/audit-log', {}, token),
  },
  sync: {
    trigger: (token: string) =>
      apiRequest<{ status: string }>('/api/sync', { method: 'POST' }, token),
  },
  chat: {
    createConversation: (token: string) =>
      apiRequest<{ conversation: { id: string; title: string; createdAt: string } }>('/api/chat/conversations', { method: 'POST' }, token),
    listConversations: (token: string) =>
      apiRequest<{ conversations: Array<{ id: string; title: string; updatedAt: string }> }>('/api/chat/conversations', {}, token),
    getMessages: (token: string, conversationId: string) =>
      apiRequest<{ messages: Array<{ id: string; role: string; content: string; toolName?: string; createdAt: string }> }>(`/api/chat/conversations/${conversationId}/messages`, {}, token),
  },
};
