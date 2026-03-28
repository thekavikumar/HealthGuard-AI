import { getAccessToken } from '@/lib/auth0';
import { api } from '@/lib/api';
import Link from 'next/link';
import { Calendar, FileText, ChevronRight } from 'lucide-react';
import { formatDate, formatRelativeTime } from '@/lib/utils';

export default async function BriefsPage() {
  const token = await getAccessToken();
  const { briefs } = await api.briefs.list(token).catch(() => ({ briefs: [] }));

  return (
    <div className="max-w-3xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Pre-Visit Briefs</h1>
        <p className="text-slate-500 mt-1">AI-generated summaries and personalized questions for upcoming appointments.</p>
      </div>

      {briefs.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-600 font-medium">No briefs yet</p>
          <p className="text-slate-400 text-sm mt-1">Briefs are auto-generated 48h before appointments.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {briefs.map(brief => (
            <Link
              key={brief.id}
              href={`/briefs/${brief.id}`}
              className="block bg-white rounded-xl border border-slate-200 hover:border-green-300 hover:shadow-sm transition-all p-4"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-green-100 rounded-xl flex flex-col items-center justify-center flex-shrink-0">
                  <Calendar className="w-5 h-5 text-green-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800">{brief.specialty} — {brief.providerName}</p>
                  <p className="text-slate-500 text-sm">{formatDate(brief.appointmentDate)}</p>
                  <p className="text-slate-400 text-xs mt-1">
                    {brief.geminiQuestions.length} questions generated · Brief ready {formatRelativeTime(brief.generatedAt)}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 flex-shrink-0" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
