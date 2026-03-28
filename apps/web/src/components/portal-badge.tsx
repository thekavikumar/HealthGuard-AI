import { cn } from '@/lib/utils';
import type { PortalId } from '@/lib/api';

const PORTAL_META: Record<PortalId, { name: string; color: string; bg: string; abbr: string }> = {
  athenahealth: { name: 'athenahealth', color: 'text-blue-700', bg: 'bg-blue-100', abbr: 'AH' },
  'cvs-pharmacy': { name: 'CVS Pharmacy', color: 'text-red-700', bg: 'bg-red-100', abbr: 'CVS' },
  cigna: { name: 'Cigna Insurance', color: 'text-sky-700', bg: 'bg-sky-100', abbr: 'CIG' },
  'google-fit': { name: 'Google Fit', color: 'text-green-700', bg: 'bg-green-100', abbr: 'GF' },
};

export function PortalBadge({ portalId, size = 'sm' }: { portalId: string; size?: 'sm' | 'md' }) {
  const meta = PORTAL_META[portalId as PortalId] ?? { name: portalId, color: 'text-slate-700', bg: 'bg-slate-100', abbr: '?' };
  return (
    <span className={cn(
      'inline-flex items-center gap-1 rounded-full font-medium',
      meta.bg, meta.color,
      size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm',
    )}>
      {meta.name}
    </span>
  );
}

export function getPortalMeta(portalId: string) {
  return PORTAL_META[portalId as PortalId] ?? { name: portalId, color: 'text-slate-700', bg: 'bg-slate-100', abbr: '?' };
}
