'use client';

import { useState } from 'react';
import type { PortalConnection } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Trash2, Clock, CheckCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';

const SCOPE_LABELS: Record<string, string> = {
  'patient/Patient.read': 'Demographics',
  'patient/Condition.read': 'Conditions',
  'patient/MedicationRequest.read': 'Prescriptions',
  'patient/Observation.read': 'Lab results',
  'patient/Immunization.read': 'Immunizations',
  'patient/Appointment.read': 'Appointments',
  'rx-history:read': 'Prescription history',
  'refill:read': 'Refill status',
  'coverage:read': 'Insurance coverage',
  'claims:read': 'Claims history',
  'benefits:read': 'Plan benefits',
};

const PORTAL_COLORS: Record<string, string> = {
  athenahealth: 'bg-blue-600',
  'cvs-pharmacy': 'bg-red-600',
  cigna: 'bg-sky-600',
  'google-fit': 'bg-green-600',
};

export function ConnectionCard({
  connection, name, description, scopes, color,
}: {
  connection: PortalConnection;
  name: string;
  description: string;
  scopes: string[];
  color: string;
}) {
  const [revoking, setRevoking] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const router = useRouter();

  async function revoke() {
    setRevoking(true);
    try {
      await fetch(`/api/proxy/connections/${connection.portalId}`, { method: 'DELETE' });
      router.refresh();
    } finally {
      setRevoking(false);
      setShowConfirm(false);
    }
  }

  const portalColor = PORTAL_COLORS[connection.portalId] ?? 'bg-slate-600';

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <div className="flex items-start gap-4">
        <div className={`w-10 h-10 rounded-lg ${portalColor} flex items-center justify-center flex-shrink-0`}>
          <span className="text-white font-bold text-sm">{name[0]}</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-slate-800">{name}</p>
            <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
              <CheckCircle className="w-3.5 h-3.5" />
              Connected
            </span>
          </div>
          <p className="text-slate-500 text-sm">{description}</p>

          {/* Scopes */}
          <div className="flex flex-wrap gap-1 mt-2">
            {scopes.map(s => (
              <span key={s} className="text-xs bg-green-50 text-green-700 border border-green-200 px-2 py-0.5 rounded-full">
                ✓ {SCOPE_LABELS[s] ?? s}
              </span>
            ))}
          </div>

          {/* Timestamps */}
          <div className="flex items-center gap-4 mt-2 text-xs text-slate-400">
            {connection.lastSyncedAt && (
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Synced {formatRelativeTime(connection.lastSyncedAt)}
              </span>
            )}
            {connection.lastAccessedAt && (
              <span>Last accessed {formatRelativeTime(connection.lastAccessedAt)}</span>
            )}
          </div>
        </div>

        {/* Revoke */}
        <div className="flex-shrink-0">
          {!showConfirm ? (
            <button
              onClick={() => setShowConfirm(true)}
              className="flex items-center gap-1 text-slate-400 hover:text-red-500 text-xs px-3 py-1.5 rounded-lg hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Revoke
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={revoke}
                disabled={revoking}
                className="text-xs bg-red-500 hover:bg-red-600 text-white px-3 py-1.5 rounded-lg font-medium"
              >
                {revoking ? 'Revoking...' : 'Confirm'}
              </button>
              <button
                onClick={() => setShowConfirm(false)}
                className="text-xs text-slate-500 px-2 py-1.5"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
