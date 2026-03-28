import { Shield, Activity, Bell, FileText } from 'lucide-react';

const FEATURES = [
  { icon: Shield, title: 'Token Vault Security', desc: 'Your OAuth credentials are encrypted in Auth0 Token Vault. Agents act on your behalf without ever holding your passwords.' },
  { icon: Activity, title: 'Conflict Detection', desc: 'When two portals disagree on your medication dosage, we surface the conflict and let you resolve it authoritatively.' },
  { icon: Bell, title: 'Drug Interaction Alerts', desc: 'Live OpenFDA checks catch dangerous combinations the moment a new prescription appears — with step-up MFA before you acknowledge.' },
  { icon: FileText, title: 'Pre-Visit Briefs', desc: 'Gemini generates 5 personalized questions 48h before each appointment, based on your full health graph.' },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 to-slate-800">
      {/* Hero */}
      <div className="max-w-3xl mx-auto px-6 pt-24 pb-16 text-center">
        <div className="inline-flex items-center gap-2 bg-green-900/40 text-green-400 text-xs px-3 py-1.5 rounded-full mb-6 border border-green-800">
          <Shield className="w-3.5 h-3.5" />
          Secured by Auth0 Token Vault
        </div>
        <h1 className="text-5xl font-bold text-white mb-4 leading-tight">
          HealthGuard AI
        </h1>
        <p className="text-xl text-slate-400 mb-10 leading-relaxed">
          Your autonomous health co-pilot. Unified medical records, proactive drug interaction alerts, and AI-generated pre-visit briefs — across every portal, with every credential locked in Auth0 Token Vault.
        </p>
        <a
          href="/api/auth/login?returnTo=/dashboard"
          className="inline-block bg-green-600 hover:bg-green-500 text-white font-bold px-10 py-4 rounded-xl text-lg transition-colors shadow-lg shadow-green-900/30"
        >
          Try as Demo Patient →
        </a>
        <p className="text-slate-500 text-sm mt-3">No signup needed · One-click demo access</p>
      </div>

      {/* Features */}
      <div className="max-w-4xl mx-auto px-6 pb-24 grid grid-cols-2 gap-4">
        {FEATURES.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
            <Icon className="w-6 h-6 text-green-500 mb-3" />
            <h3 className="text-white font-semibold mb-1">{title}</h3>
            <p className="text-slate-400 text-sm leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
