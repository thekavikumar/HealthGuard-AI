import type { Metadata } from 'next';
import './globals.css';
import { UserProvider } from '@auth0/nextjs-auth0/client';

export const metadata: Metadata = {
  title: 'HealthGuard AI — Your Autonomous Health Co-Pilot',
  description: 'Unified health intelligence across all your medical portals',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-50">
        <UserProvider>{children}</UserProvider>
      </body>
    </html>
  );
}
