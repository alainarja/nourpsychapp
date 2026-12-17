import Image from 'next/image';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { signOut } from '@/app/actions/auth';
import { DemoBanner } from '@/components/demo-mode';
import { Nav } from '@/components/nav';
import { Skeleton } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/session';

// Shell for every signed-in page. The frame is static; only the admin badge reads the session.
// Each page's data also calls requireAdmin(), so nothing renders without a valid session.
export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-1 flex-col md:flex-row">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-4 px-4 py-3 md:flex-col md:items-stretch md:gap-6 md:py-6">
          <Link href="/" className="flex items-center gap-2">
            <Image src="/logo.png" alt="Shift & Thrive" width={72} height={45} className="h-9 w-auto" priority />
            <span className="text-xs font-semibold uppercase tracking-wider text-tan">Admin</span>
          </Link>
          <div className="hidden md:block">
            <Nav />
          </div>
          <div className="md:mt-auto">
            <Suspense fallback={<Skeleton className="h-9 w-32" />}>
              <AdminBadge />
            </Suspense>
          </div>
        </div>
        <div className="overflow-x-auto px-4 pb-3 md:hidden">
          <Nav />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">
          <Suspense fallback={null}>
            <DemoBanner />
          </Suspense>
          {children}
        </div>
      </main>
    </div>
  );
}

async function AdminBadge() {
  const admin = await requireAdmin();
  return (
    <div className="flex items-center gap-3 md:flex-col md:items-stretch md:gap-2">
      <div className="min-w-0 text-right md:text-left">
        <div className="truncate text-sm font-medium text-ink">{admin.name}</div>
        <div className="truncate text-xs text-muted">{admin.email}</div>
      </div>
      <form action={signOut}>
        <button type="submit" className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:bg-sand md:w-full">
          Sign out
        </button>
      </form>
    </div>
  );
}
