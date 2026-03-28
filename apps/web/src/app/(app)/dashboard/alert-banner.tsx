'use client';
// Re-exported for layout use
export function AlertBanner({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
      {count} critical alert{count > 1 ? 's' : ''} need your attention.{' '}
      <a href="/alerts" className="font-semibold underline">View →</a>
    </div>
  );
}
