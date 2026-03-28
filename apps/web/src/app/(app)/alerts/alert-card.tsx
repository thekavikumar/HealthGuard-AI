'use client';

import { useState } from 'react';
import type { Alert } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { ShieldAlert, AlertTriangle, Info, ChevronDown, ChevronUp } from 'lucide-react';

const SEVERITY_STYLES = {
  critical: {
    border: 'border-red-200',
    header: 'bg-red-50',
    icon: ShieldAlert,
    iconColor: 'text-red-600',
    badge: 'bg-red-100 text-red-700',
  },
  warning: {
    border: 'border-amber-200',
    header: 'bg-amber-50',
    icon: AlertTriangle,
    iconColor: 'text-amber-600',
    badge: 'bg-amber-100 text-amber-700',
  },
  info: {
    border: 'border-blue-200',
    header: 'bg-blue-50',
    icon: Info,
    iconColor: 'text-blue-500',
    badge: 'bg-blue-100 text-blue-700',
  },
};

const TYPE_LABELS = {
  'drug-interaction': 'Drug Interaction',
  'overdue-screening': 'Overdue Screening',
  'lab-trend': 'Lab Trend',
  'vaccine-gap': 'Vaccine Gap',
};

export function AlertCard({ alert }: { alert: Alert }) {
  const [expanded, setExpanded] = useState(alert.severity === 'critical');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const styles = SEVERITY_STYLES[alert.severity];
  const Icon = styles.icon;

  async function acknowledge() {
    if (alert.stepUpRequired) {
      // Redirect to Auth0 with require:stepup scope to get MFA token
      window.location.href = `/api/auth/login?returnTo=/alerts&scope=openid profile email require:stepup`;
      return;
    }
    setLoading(true);
    try {
      await fetch(`/api/proxy/alerts/${alert.id}/acknowledge`, { method: 'POST' });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`bg-white rounded-xl border overflow-hidden ${styles.border}`}>
      {/* Header */}
      <div className={`px-4 py-3 flex items-start gap-3 ${styles.header}`}>
        <Icon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${styles.iconColor}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${styles.badge}`}>
              {TYPE_LABELS[alert.type]}
            </span>
            {alert.stepUpRequired && (
              <span className="text-xs bg-slate-800 text-white px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                🔐 MFA required
              </span>
            )}
          </div>
          <p className="text-slate-800 font-semibold text-sm mt-1">{alert.payload.title}</p>
        </div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-slate-400 hover:text-slate-600 flex-shrink-0"
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Body */}
      {expanded && (
        <div className="px-4 py-4">
          <p className="text-slate-600 text-sm leading-relaxed mb-4">{alert.payload.description}</p>

          {alert.payload.affectedMedications && (
            <div className="mb-4">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Affected Medications</p>
              <div className="flex flex-wrap gap-2">
                {alert.payload.affectedMedications.map(med => (
                  <span key={med} className="text-xs bg-red-50 text-red-700 border border-red-200 px-2 py-1 rounded-lg">{med}</span>
                ))}
              </div>
            </div>
          )}

          {alert.stepUpRequired && (
            <div className="mb-4 p-3 bg-slate-800 rounded-lg text-xs text-slate-300 flex items-center gap-2">
              <span>🔐</span>
              <span>Acknowledging this alert requires MFA verification — this action will be logged with your authenticated identity.</span>
            </div>
          )}

          <button
            onClick={acknowledge}
            disabled={loading}
            className="w-full bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium py-2.5 rounded-lg transition-colors disabled:opacity-50"
          >
            {loading ? 'Processing...' : alert.stepUpRequired ? '🔐 Authenticate & Acknowledge' : 'Acknowledge Alert'}
          </button>
        </div>
      )}
    </div>
  );
}
