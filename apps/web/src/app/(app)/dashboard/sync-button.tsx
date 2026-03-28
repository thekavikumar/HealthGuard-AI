'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function SyncButton() {
  const [syncing, setSyncing] = useState(false);
  const [done, setDone] = useState(false);
  const router = useRouter();

  async function triggerSync() {
    setSyncing(true);
    try {
      await fetch('/api/proxy/sync', { method: 'POST' });
      setDone(true);
      setTimeout(() => {
        setDone(false);
        router.refresh();
      }, 2000);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <button
      onClick={triggerSync}
      disabled={syncing}
      className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
      {done ? 'Sync started' : syncing ? 'Syncing...' : 'Sync now'}
    </button>
  );
}
