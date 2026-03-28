import { getAccessToken } from '@/lib/auth0';
import { api } from '@/lib/api';
import { ConnectionCard } from './connection-card';
import { Shield, Plus } from 'lucide-react';

const AVAILABLE_PORTALS = [
  {
    id: 'athenahealth' as const,
    name: 'athenahealth',
    description: 'Primary care & specialist records',
    scopes: ['Medical conditions', 'Prescriptions', 'Lab results', 'Immunizations', 'Appointments'],
    color: 'bg-blue-600',
  },
  {
    id: 'cvs-pharmacy' as const,
    name: 'CVS Pharmacy',
    description: 'Prescription history & refills',
    scopes: ['Prescription history', 'Refill status'],
    color: 'bg-red-600',
  },
  {
    id: 'cigna' as const,
    name: 'Cigna Insurance',
    description: 'Coverage, claims & benefits',
    scopes: ['Insurance coverage', 'Claims history', 'Plan benefits'],
    color: 'bg-sky-600',
  },
];

export default async function ConnectionsPage() {
  const token = await getAccessToken();

  const { connections } = await api.connections.list(token).catch(() => ({ connections: [] }));
  const connectedIds = new Set(connections.map(c => c.portalId));

  return (
    <div className="max-w-3xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Connection Hub</h1>
        <p className="text-slate-500 mt-1">
          Manage which health portals HealthGuard AI can access. All credentials are stored in Auth0 Token Vault — never on our servers.
        </p>
      </div>

      {/* Auth0 Token Vault badge */}
      <div className="mb-6 flex items-center gap-3 px-4 py-3 bg-slate-800 rounded-xl">
        <Shield className="w-5 h-5 text-green-400 flex-shrink-0" />
        <div>
          <p className="text-white text-sm font-medium">Secured by Auth0 Token Vault</p>
          <p className="text-slate-400 text-xs">Your OAuth credentials are encrypted and isolated. Each agent only receives the token it needs.</p>
        </div>
      </div>

      {/* Connected portals */}
      {connections.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">Connected</h2>
          <div className="space-y-3">
            {connections.map(conn => {
              const meta = AVAILABLE_PORTALS.find(p => p.id === conn.portalId);
              return (
                <ConnectionCard
                  key={conn.id}
                  connection={conn}
                  name={meta?.name ?? conn.portalId}
                  description={meta?.description ?? ''}
                  scopes={conn.scopes}
                  color={meta?.color ?? 'bg-slate-600'}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Available to connect */}
      <div>
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">
          {connections.length === 0 ? 'Connect a Portal' : 'Add More'}
        </h2>
        <div className="space-y-3">
          {AVAILABLE_PORTALS.filter(p => !connectedIds.has(p.id)).map(portal => (
            <div key={portal.id} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-4">
              <div className={`w-10 h-10 rounded-lg ${portal.color} flex items-center justify-center flex-shrink-0`}>
                <span className="text-white font-bold text-sm">{portal.name[0]}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-800">{portal.name}</p>
                <p className="text-slate-500 text-sm">{portal.description}</p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {portal.scopes.map(s => (
                    <span key={s} className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{s}</span>
                  ))}
                </div>
              </div>
              <a
                href={`/api/proxy/connections/${portal.id}/init`}
                className="flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors flex-shrink-0"
              >
                <Plus className="w-4 h-4" />
                Connect
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
