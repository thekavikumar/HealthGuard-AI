'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@auth0/nextjs-auth0/client';
import { Shield, Activity, Bell, FileText, Share2, BookOpen, LogOut, MessageSquare } from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/chat', label: 'AI Chat', icon: MessageSquare },
  { href: '/dashboard', label: 'Health Graph', icon: Activity },
  { href: '/connections', label: 'Connections', icon: Shield },
  { href: '/alerts', label: 'Alerts', icon: Bell },
  { href: '/briefs', label: 'Pre-Visit Briefs', icon: FileText },
  { href: '/share/create', label: 'Doctor Share', icon: Share2 },
  { href: '/audit', label: 'Audit Log', icon: BookOpen },
];

export function Nav({ alertCount = 0 }: { alertCount?: number }) {
  const pathname = usePathname();
  const { user } = useUser();

  return (
    <nav className="fixed left-0 top-0 h-full w-56 bg-slate-900 flex flex-col z-40">
      {/* Logo */}
      <div className="px-4 py-5 border-b border-slate-700">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-white font-bold text-sm leading-tight">HealthGuard</p>
            <p className="text-green-400 text-xs">AI Co-Pilot</p>
          </div>
        </div>
      </div>

      {/* Nav items */}
      <div className="flex-1 py-4 overflow-y-auto">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href || pathname.startsWith(href + '/');
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-3 px-4 py-2.5 text-sm transition-colors relative',
                isActive
                  ? 'text-white bg-slate-700'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800',
              )}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              <span>{label}</span>
              {href === '/alerts' && alertCount > 0 && (
                <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                  {alertCount > 9 ? '9+' : alertCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      {/* User + logout */}
      {user && (
        <div className="px-4 py-4 border-t border-slate-700">
          <p className="text-slate-400 text-xs truncate mb-2">{user.email}</p>
          <a
            href="/api/auth/logout"
            className="flex items-center gap-2 text-slate-400 hover:text-white text-sm transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </a>
        </div>
      )}
    </nav>
  );
}
