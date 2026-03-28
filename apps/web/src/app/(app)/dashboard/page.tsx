import { getAccessToken } from '@/lib/auth0';
import { api } from '@/lib/api';
import { ConflictCard } from './conflict-card';
import { AlertBanner } from './alert-banner';
import { formatRelativeTime } from '@/lib/utils';

export default async function DashboardPage() {
  const token = await getAccessToken();

  const [conflictsData, alertsData] = await Promise.allSettled([
    api.healthGraph.conflicts(token),
    api.alerts.list(token),
  ]);

  const conflicts = conflictsData.status === 'fulfilled' ? conflictsData.value.conflicts : [];
  const alerts = alertsData.status === 'fulfilled' ? alertsData.value.alerts : [];
  const criticalAlerts = alerts.filter(a => a.severity === 'critical' && !a.acknowledgedAt);

  return (
    <div className="max-w-4xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Health Graph</h1>
        <p className="text-slate-500 mt-1">Your unified medical record, reconciled across all connected portals.</p>
      </div>

      {/* Critical alert banner */}
      {criticalAlerts.length > 0 && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3">
          <div className="w-5 h-5 bg-red-500 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
            <span className="text-white text-xs font-bold">!</span>
          </div>
          <div>
            <p className="text-red-800 font-semibold text-sm">{criticalAlerts.length} critical alert{criticalAlerts.length > 1 ? 's' : ''} require your attention</p>
            <p className="text-red-600 text-sm mt-0.5">{criticalAlerts[0]!.payload.title}</p>
            <a href="/alerts" className="text-red-700 text-sm font-medium underline mt-1 inline-block">View alerts →</a>
          </div>
        </div>
      )}

      {/* Data source status */}
      <div className="mb-8 grid grid-cols-3 gap-4">
        {[
          { portal: 'athenahealth', label: 'Primary Care', resources: '3 conditions, 3 meds, 5 labs' },
          { portal: 'cvs-pharmacy', label: 'Pharmacy', resources: '4 prescriptions' },
          { portal: 'cigna', label: 'Insurance', resources: 'Coverage active' },
        ].map(({ portal, label, resources }) => (
          <div key={portal} className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-2 h-2 rounded-full bg-green-500" />
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</span>
            </div>
            <p className="text-sm font-semibold text-slate-800 capitalize">{portal.replace('-', ' ')}</p>
            <p className="text-xs text-slate-400 mt-1">{resources}</p>
          </div>
        ))}
      </div>

      {/* Conflicts */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-slate-800">
            Data Conflicts
            {conflicts.length > 0 && (
              <span className="ml-2 bg-amber-100 text-amber-700 text-xs px-2 py-0.5 rounded-full font-bold">
                {conflicts.length} unresolved
              </span>
            )}
          </h2>
        </div>

        {conflicts.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-green-600 text-xl">✓</span>
            </div>
            <p className="text-slate-600 font-medium">No conflicts detected</p>
            <p className="text-slate-400 text-sm mt-1">Your portal records are consistent.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {conflicts.map(conflict => (
              <ConflictCard key={conflict.id} conflict={conflict} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
