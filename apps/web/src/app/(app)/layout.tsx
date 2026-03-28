import { Nav } from '@/components/nav';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // Auth is enforced by middleware.ts — no session check needed here
  return (
    <div className="flex min-h-screen">
      <Nav />
      <main className="flex-1 ml-56 p-8 min-h-screen">
        {children}
      </main>
    </div>
  );
}
