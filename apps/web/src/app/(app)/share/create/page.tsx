'use client';

import { useState } from 'react';
import { Share2, Check, Copy, Trash2 } from 'lucide-react';
import { timeUntil } from '@/lib/utils';

const SCOPE_OPTIONS = [
  { id: 'medications', label: 'Medications', description: 'Active prescriptions and dosages' },
  { id: 'conditions', label: 'Conditions', description: 'Medical diagnoses and history' },
  { id: 'labs', label: 'Lab Results', description: 'Blood work and vital signs' },
  { id: 'immunizations', label: 'Immunizations', description: 'Vaccine history' },
  { id: 'appointments', label: 'Appointments', description: 'Upcoming scheduled visits' },
];

const EXPIRY_OPTIONS = [
  { hours: 24, label: '24 hours' },
  { hours: 48, label: '48 hours' },
  { hours: 72, label: '72 hours' },
];

export default function DoctorSharePage() {
  const [selectedScopes, setSelectedScopes] = useState<string[]>(['medications', 'conditions', 'labs']);
  const [expiryHours, setExpiryHours] = useState(24);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ shareUrl: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function toggleScope(id: string) {
    setSelectedScopes(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  }

  async function createShare() {
    setLoading(true);
    try {
      const res = await fetch('/api/proxy/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopes: selectedScopes, expiryHours }),
      });
      const data = await res.json() as { shareUrl?: string; share?: { expiresAt: string }; error?: string };
      if (!res.ok || !data.share) {
        alert(data.error ?? 'Failed to create share link. Step-up authentication may be required.');
        return;
      }
      setResult({ shareUrl: data.shareUrl!, expiresAt: data.share.expiresAt });
    } finally {
      setLoading(false);
    }
  }

  async function copyLink() {
    if (result) {
      await navigator.clipboard.writeText(result.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="max-w-xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Share with Doctor</h1>
        <p className="text-slate-500 mt-1">
          Generate a time-limited, read-only link for your healthcare provider. They see only what you choose to share.
        </p>
      </div>

      {!result ? (
        <div className="space-y-6">
          {/* Scope selector */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-800 mb-4">What to share</h2>
            <div className="space-y-2">
              {SCOPE_OPTIONS.map(scope => {
                const selected = selectedScopes.includes(scope.id);
                return (
                  <button
                    key={scope.id}
                    onClick={() => toggleScope(scope.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors text-left ${
                      selected
                        ? 'border-green-300 bg-green-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      selected ? 'border-green-600 bg-green-600' : 'border-slate-300'
                    }`}>
                      {selected && <Check className="w-3 h-3 text-white" />}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-800">{scope.label}</p>
                      <p className="text-xs text-slate-400">{scope.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expiry selector */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-800 mb-4">Link expires after</h2>
            <div className="flex gap-3">
              {EXPIRY_OPTIONS.map(opt => (
                <button
                  key={opt.hours}
                  onClick={() => setExpiryHours(opt.hours)}
                  className={`flex-1 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                    expiryHours === opt.hours
                      ? 'border-green-600 bg-green-600 text-white'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Step-up notice */}
          <div className="flex items-start gap-3 px-4 py-3 bg-slate-800 rounded-xl">
            <span className="text-lg flex-shrink-0">🔐</span>
            <p className="text-slate-300 text-sm">
              Generating this link requires MFA verification to confirm it's you authorizing access.
            </p>
          </div>

          <button
            onClick={createShare}
            disabled={loading || selectedScopes.length === 0}
            className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            {loading ? 'Generating...' : 'Generate Secure Share Link'}
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-green-200 overflow-hidden">
          <div className="bg-green-50 px-5 py-4 flex items-center gap-3">
            <div className="w-8 h-8 bg-green-600 rounded-full flex items-center justify-center">
              <Check className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="font-semibold text-green-800">Share link created</p>
              <p className="text-green-600 text-xs">Expires in {timeUntil(result.expiresAt)} · Read-only · {selectedScopes.length} data categories</p>
            </div>
          </div>
          <div className="p-5">
            <div className="bg-slate-50 rounded-lg p-3 flex items-center gap-2 mb-4">
              <p className="text-slate-600 text-sm flex-1 truncate font-mono">{result.shareUrl}</p>
              <button
                onClick={copyLink}
                className="flex items-center gap-1 text-green-600 hover:text-green-700 text-sm font-medium flex-shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-slate-500 text-xs text-center">
              Share this link with your doctor. No login required on their end. <a href="/share/create" className="text-green-600 underline">Create another</a>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
