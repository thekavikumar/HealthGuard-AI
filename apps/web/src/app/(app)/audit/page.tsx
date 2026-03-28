import { getAccessToken } from '@/lib/auth0';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { PortalBadge } from '@/components/portal-badge';

const ACTOR_LABELS: Record<string, { label: string; color: string }> = {
  'portal-agent': { label: 'Portal Agent', color: 'bg-blue-100 text-blue-700' },
  'alert-agent': { label: 'Alert Agent', color: 'bg-red-100 text-red-700' },
  'brief-agent': { label: 'Brief Agent', color: 'bg-green-100 text-green-700' },
  'orchestrator': { label: 'Orchestrator', color: 'bg-purple-100 text-purple-700' },
  'user': { label: 'You', color: 'bg-slate-100 text-slate-600' },
};

const ACTION_ICONS: Record<string, string> = {
  SYNC_PORTAL: '🔄',
  DRUG_INTERACTION_CHECK: '💊',
  GENERATE_BRIEF: '📄',
  ACKNOWLEDGE_ALERT: '✓',
  RESOLVE_CONFLICT: '⚖️',
  CREATE_SHARE_TOKEN: '🔗',
  REVOKE_SHARE_TOKEN: '🚫',
  REVOKE_CONNECTION: '🔒',
  MANUAL_SYNC_TRIGGERED: '▶',
};

export default async function AuditPage() {
  const token = await getAccessToken();
  const { entries } = await api.auditLog.list(token).catch(() => ({ entries: [] }));

  return (
    <div className="max-w-3xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Audit Log</h1>
        <p className="text-slate-500 mt-1">Every agent action and user interaction with your health data.</p>
      </div>

      {entries.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <p className="text-slate-400">No audit events yet.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {entries.map((entry, i) => {
            const actor = ACTOR_LABELS[entry.actor] ?? { label: entry.actor, color: 'bg-slate-100 text-slate-600' };
            const icon = ACTION_ICONS[entry.action] ?? '•';
            return (
              <div key={entry.id} className={`px-5 py-3 flex items-start gap-4 ${i !== entries.length - 1 ? 'border-b border-slate-100' : ''}`}>
                <span className="text-base flex-shrink-0 mt-0.5">{icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${actor.color}`}>{actor.label}</span>
                    <span className="text-xs text-slate-500">{entry.action.replace(/_/g, ' ')}</span>
                    {entry.portal && <PortalBadge portalId={entry.portal} />}
                  </div>
                  {entry.metadata && Object.keys(entry.metadata).length > 0 && (
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      {Object.entries(entry.metadata).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                    </p>
                  )}
                </div>
                <span className="text-xs text-slate-400 flex-shrink-0">{formatRelativeTime(entry.createdAt)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
