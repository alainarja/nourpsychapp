import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge, Card, PageHeader, Skeleton } from '@/components/ui';
import { COLLECTION_CONFIG, GROUPS } from '@/lib/admin/collections';
import { collectionCounts } from '@/lib/admin/data';
import { COLLECTIONS } from '@/lib/schemas';

export const metadata: Metadata = { title: 'Data' };

export default function DataIndexPage() {
  return (
    <>
      <PageHeader title="Data" description="Browse and edit every collection the app uses." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Collections />
      </Suspense>
    </>
  );
}

async function Collections() {
  const counts = await collectionCounts();
  return (
    <div className="space-y-8">
      {GROUPS.map((group) => {
        const names = COLLECTIONS.filter((c) => COLLECTION_CONFIG[c].group === group);
        return (
          <section key={group}>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{group}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {names.map((name) => {
                const c = COLLECTION_CONFIG[name];
                const body = (
                  <Card className={c.restricted ? 'h-full bg-page p-4' : 'h-full p-4 transition-colors hover:border-tan'}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-ink">{c.label}</span>
                      <span className="text-sm tabular-nums text-muted">{counts[name]}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted">{c.description}</p>
                    {c.restricted && <div className="mt-2"><Badge tone="warn">Restricted: clinical / personal data</Badge></div>}
                    {c.managedAt && <div className="mt-2"><Badge tone="navy">Edited on the {c.managedAt.label} page</Badge></div>}
                  </Card>
                );
                return c.restricted ? <div key={name}>{body}</div> : <Link key={name} href={c.managedAt?.href ?? `/data/${name}`}>{body}</Link>;
              })}
            </div>
          </section>
        );
      })}
      <p className="text-sm text-muted">
        Restricted collections hold therapy notes, messages, Mirror chats, assessments, medications and wellbeing journals.
        They are not browsable here; dedicated, access-logged screens come in a later phase.
      </p>
    </div>
  );
}
