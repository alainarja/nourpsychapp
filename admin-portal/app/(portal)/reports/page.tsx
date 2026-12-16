import Link from 'next/link';
import { Suspense } from 'react';
import { one, type Search } from '@/components/people-ui';
import { Badge, Card, dateTime, EmptyState, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { listReports } from '@/lib/admin/operations';

export const metadata = { title: 'Reports' };

const TYPE: Record<string, string> = { review: 'Review', user: 'Account', message: 'Message', product: 'Product' };

export default function ReportsPage({ searchParams }: PageProps<'/reports'>) {
  return (
    <>
      <PageHeader title="Reports" description="Things people flagged in the app. Open one to look at it and decide." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: Promise<Search> }) {
  const status = one((await searchParams).status) || 'open';
  const { items } = await listReports(status);
  return (
    <>
      <div className="mb-3 flex gap-1 text-sm">
        {[['open', 'Open'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['all', 'All']].map(([v, l]) => (
          <Link key={v} href={`/reports?status=${v}`} className={status === v ? 'rounded-lg bg-navy-soft px-2.5 py-1 font-medium text-navy' : 'rounded-lg px-2.5 py-1 text-muted hover:text-ink'}>{l}</Link>
        ))}
      </div>
      {items.length === 0 ? <Card><EmptyState title={status === 'open' ? 'Nothing to moderate' : 'Nothing here'} /></Card> : (
        <Card>
          <ul className="divide-y divide-line">
            {items.map((r) => (
              <li key={r.id}>
                <Link href={`/reports/${r.id}`} className="block px-4 py-3 hover:bg-page">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="navy">{TYPE[r.type] ?? r.type}</Badge>
                    <span className="font-medium text-ink">{r.reason}</span>
                    <Badge tone={r.status === 'open' ? 'warn' : toneFor(r.status)}>{r.status}</Badge>
                  </div>
                  <p className="mt-1 truncate text-sm text-muted">{r.target ? `${r.target.title}: ${r.target.text}` : 'The reported item no longer exists.'}</p>
                  <p className="text-xs text-muted">Reported by {r.reporter?.name ?? 'a deleted account'} · {dateTime(r.createdAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
