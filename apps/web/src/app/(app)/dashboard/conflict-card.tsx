'use client';

import { useState } from 'react';
import type { Conflict } from '@/lib/api';
import { PortalBadge } from '@/components/portal-badge';
import { useRouter } from 'next/navigation';

export function ConflictCard({ conflict }: { conflict: Conflict }) {
  const [loading, setLoading] = useState<string | null>(null);
  const router = useRouter();

  async function resolve(chosenPortal: string, chosenValue: unknown) {
    setLoading(chosenPortal);
    try {
      const res = await fetch(`/api/proxy/conflicts/${conflict.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chosenPortal, chosenValue }),
      });
      if (res.ok) router.refresh();
    } finally {
      setLoading(null);
    }
  }

  const valueA = conflict.sourceAValue;
  const valueB = conflict.sourceBValue;
  const medName = valueA.medicationName ?? valueB.medicationName ?? 'Medication';

  return (
    <div className="bg-white rounded-xl border border-amber-200 overflow-hidden">
      <div className="bg-amber-50 px-4 py-3 flex items-center gap-2">
        <span className="text-amber-600 text-sm font-bold">⚠</span>
        <span className="text-amber-800 font-semibold text-sm">Dosage Conflict — {medName}</span>
        <span className="ml-auto text-amber-600 text-xs">{conflict.resourceType}</span>
      </div>
      <div className="p-4">
        <p className="text-slate-600 text-sm mb-4">
          Two portals report different doses for <strong>{medName}</strong>. Choose the correct version to update your health record.
        </p>
        <div className="grid grid-cols-2 gap-3">
          {[
            { portal: conflict.sourceAPortal, value: valueA },
            { portal: conflict.sourceBPortal, value: valueB },
          ].map(({ portal, value }) => (
            <button
              key={portal}
              onClick={() => resolve(portal, value)}
              disabled={loading !== null}
              className="border-2 border-slate-200 hover:border-green-400 hover:bg-green-50 rounded-lg p-3 text-left transition-colors disabled:opacity-50 group"
            >
              <PortalBadge portalId={portal} />
              <p className="text-slate-900 font-bold mt-2 text-lg">{value.dose ?? 'Unknown'}</p>
              <p className="text-slate-400 text-xs mt-1">
                {loading === portal ? 'Saving...' : 'Click to select as correct'}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
