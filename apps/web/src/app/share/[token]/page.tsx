import { Shield, Clock } from 'lucide-react';
import { timeUntil } from '@/lib/utils';

const API_BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function getSharedData(token: string) {
  const res = await fetch(`${API_BASE}/api/share/${token}`, { cache: 'no-store' });
  if (!res.ok) return null;
  return res.json() as Promise<{
    shareInfo: { expiresAt: string; scopes: string[] };
    medications?: unknown[];
    conditions?: unknown[];
    observations?: unknown[];
    immunizations?: unknown[];
  }>;
}

function MedRow({ med }: { med: Record<string, unknown> }) {
  const name = (med['medicationCodeableConcept'] as { text?: string } | undefined)?.text ?? 'Unknown';
  const dose = ((med['dosageInstruction'] as Array<{ text?: string }> | undefined)?.[0])?.text ?? 'N/A';
  return (
    <div className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
      <span className="text-slate-800 text-sm font-medium">{name}</span>
      <span className="text-slate-500 text-sm">{dose}</span>
    </div>
  );
}

export default async function PublicSharePage({ params }: { params: { token: string } }) {
  const data = await getSharedData(params.token);

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-10 max-w-sm w-full text-center">
          <p className="text-2xl mb-3">🔒</p>
          <h1 className="text-slate-900 font-bold text-lg mb-2">Link Unavailable</h1>
          <p className="text-slate-500 text-sm">This share link has expired, been revoked, or is invalid.</p>
        </div>
      </div>
    );
  }

  const { shareInfo, medications = [], conditions = [], observations = [], immunizations = [] } = data;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-slate-900 text-white px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="font-bold text-sm">HealthGuard AI — Shared Health Summary</p>
            <p className="text-slate-400 text-xs">Read-only · Authorized by patient</p>
          </div>
        </div>
      </div>

      {/* Expiry banner */}
      <div className="bg-amber-50 border-b border-amber-200 px-6 py-2">
        <div className="max-w-2xl mx-auto flex items-center gap-2 text-amber-700 text-xs">
          <Clock className="w-3.5 h-3.5" />
          Access expires in {timeUntil(shareInfo.expiresAt)} · Shared categories: {shareInfo.scopes.join(', ')}
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">
        {/* Medications */}
        {medications.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50">
              <h2 className="font-semibold text-slate-700 text-sm">Active Medications</h2>
            </div>
            <div className="px-5 py-2">
              {medications.map((med, i) => (
                <MedRow key={i} med={med as Record<string, unknown>} />
              ))}
            </div>
          </div>
        )}

        {/* Conditions */}
        {conditions.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50">
              <h2 className="font-semibold text-slate-700 text-sm">Medical Conditions</h2>
            </div>
            <div className="px-5 py-3 flex flex-wrap gap-2">
              {conditions.map((cond, i) => {
                const c = cond as { code?: { text?: string } };
                return (
                  <span key={i} className="text-sm bg-slate-100 text-slate-700 px-3 py-1 rounded-full">
                    {c.code?.text ?? 'Unknown'}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Labs */}
        {observations.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50">
              <h2 className="font-semibold text-slate-700 text-sm">Recent Lab Results</h2>
            </div>
            <div className="px-5 py-2">
              {observations.map((obs, i) => {
                const o = obs as { code?: { text?: string }; valueQuantity?: { value?: number; unit?: string }; effectiveDateTime?: string };
                const value = o.valueQuantity ? `${o.valueQuantity.value} ${o.valueQuantity.unit}` : 'N/A';
                const date = o.effectiveDateTime ? new Date(o.effectiveDateTime).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '';
                return (
                  <div key={i} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
                    <span className="text-slate-800 text-sm">{o.code?.text ?? 'Unknown'}</span>
                    <span className="text-slate-500 text-sm">{value} <span className="text-slate-400 text-xs">{date}</span></span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="text-center text-slate-400 text-xs pb-4">
          Secured by Auth0 Token Vault · Authorized by patient · This link expires automatically
        </p>
      </div>
    </div>
  );
}
