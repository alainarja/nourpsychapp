'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense } from 'react';
import { cx } from './ui';

const ITEMS = [
  { href: '/', label: 'Dashboard', match: (p: string) => p === '/' },
  { href: '/therapists', label: 'Therapists', match: (p: string) => p.startsWith('/therapists') },
  { href: '/clients', label: 'Clients', match: (p: string) => p.startsWith('/clients') },
  { href: '/organizations', label: 'Organizations', match: (p: string) => p.startsWith('/organizations') },
  { href: '/appointments', label: 'Appointments', match: (p: string) => p.startsWith('/appointments') },
  { href: '/money', label: 'Money', match: (p: string) => p.startsWith('/money') },
  { href: '/marketplace', label: 'Marketplace', match: (p: string) => p.startsWith('/marketplace') },
  { href: '/reviews', label: 'Reviews', match: (p: string) => p.startsWith('/reviews') },
  { href: '/reports', label: 'Reports', match: (p: string) => p.startsWith('/reports') },
  { href: '/notifications', label: 'Notifications', match: (p: string) => p.startsWith('/notifications') },
  { href: '/content', label: 'Content', match: (p: string) => p.startsWith('/content') },
  { href: '/settings', label: 'Settings', match: (p: string) => p.startsWith('/settings') },
  { href: '/emails', label: 'Emails', match: (p: string) => p.startsWith('/emails') },
  { href: '/data', label: 'Data', match: (p: string) => p.startsWith('/data') },
  { href: '/audit', label: 'Audit log', match: (p: string) => p.startsWith('/audit') },
];

function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav className="flex gap-1 md:flex-col">
      {ITEMS.map((item) => {
        const active = pathname !== null && item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              active ? 'bg-navy text-white' : 'text-ink hover:bg-sand',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNav() {
  return <NavLinks pathname={usePathname()} />;
}

// The URL is only known at request time, so the highlighted version streams in;
// the plain links are part of the static shell.
export function Nav() {
  return (
    <Suspense fallback={<NavLinks pathname={null} />}>
      <ActiveNav />
    </Suspense>
  );
}
