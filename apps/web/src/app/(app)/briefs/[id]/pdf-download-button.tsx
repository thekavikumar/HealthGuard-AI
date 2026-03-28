'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';

export function PdfDownloadButton({ briefId }: { briefId: string }) {
  const [loading, setLoading] = useState(false);

  async function download() {
    setLoading(true);
    try {
      const res = await fetch(`/api/proxy/briefs/${briefId}/pdf`);
      const { url } = await res.json() as { url: string };
      window.open(url, '_blank');
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={download}
      disabled={loading}
      className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
    >
      <Download className="w-4 h-4" />
      {loading ? 'Preparing...' : 'Download PDF'}
    </button>
  );
}
