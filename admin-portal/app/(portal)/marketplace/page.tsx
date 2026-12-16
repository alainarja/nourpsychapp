import Link from 'next/link';
import { Suspense } from 'react';
import { approveProductAction, rejectProductAction, setProductPublished } from '@/app/actions/content';
import { ActionButton, ReasonAction } from '@/components/people-forms';
import { one, SearchBox, Table, Tabs, type Search } from '@/components/people-ui';
import { Badge, Card, EmptyState, LinkButton, PageHeader, Skeleton, money, shortDate } from '@/components/ui';
import { listProducts, type ProductRow } from '@/lib/admin/content';

export const metadata = { title: 'Marketplace' };

export default function MarketplacePage({ searchParams }: PageProps<'/marketplace'>) {
  return (
    <>
      <PageHeader
        title="Marketplace"
        description="Workshops and digital resources sold by therapists. Every product is reviewed before clients see it, and again after the seller changes it."
        actions={<LinkButton href="/data/products/new">Add product</LinkButton>}
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Products searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const STATUS: Record<ProductRow['status'], { label: string; tone: 'ok' | 'neutral' | 'warn' | 'bad' }> = {
  pending: { label: 'To review', tone: 'warn' },
  rejected: { label: 'Changes requested', tone: 'bad' },
  published: { label: 'Listed', tone: 'ok' },
  hidden: { label: 'Hidden', tone: 'warn' },
  past: { label: 'Date passed', tone: 'neutral' },
};

function kind(p: ProductRow) {
  if (p.category === 'workshop') return p.format === 'live' ? `Live workshop · ${shortDate(p.date)} ${p.time ?? ''}` : `Recorded workshop · ${p.duration ?? 60} min`;
  return `Resource · ${p.resourceType ?? 'other'}`;
}

async function Products({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const category = one(sp.category);
  const status = one(sp.status);
  const q = one(sp.q);
  const { items, pendingCount } = await listProducts({ category, status, q });
  const href = (changes: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ category, status, q, ...changes }).filter(([, v]) => v));
    return `/marketplace${p.size ? `?${p}` : ''}`;
  };
  return (
    <>
      {pendingCount > 0 && status !== 'pending' && (
        <Link href={href({ status: 'pending' })} className="mb-4 block rounded-xl border border-warn bg-surface px-4 py-3 text-sm text-ink hover:border-tan">
          <strong>{pendingCount}</strong> product{pendingCount === 1 ? '' : 's'} waiting for review →
        </Link>
      )}
      <Tabs items={[['', 'All'], ['workshop', 'Workshops'], ['resource', 'Resources']].map(([v, label]) => ({ href: href({ category: v }), label, active: category === v }))} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
          <SearchBox action="/marketplace" q={q} placeholder="Search titles" hidden={{ category, status }} />
          <div className="flex gap-1 text-sm">
            {[['', 'Any status'], ['pending', `To review${pendingCount ? ` (${pendingCount})` : ''}`], ['published', 'Listed'], ['rejected', 'Changes requested'], ['hidden', 'Hidden'], ['past', 'Date passed']].map(([v, label]) => (
              <Link key={v} href={href({ status: v })} className={status === v ? 'rounded-lg bg-navy-soft px-2.5 py-1 font-medium text-navy' : 'rounded-lg px-2.5 py-1 text-muted hover:text-ink'}>{label}</Link>
            ))}
          </div>
        </div>
        {items.length === 0 ? (
          <EmptyState title="No products here" />
        ) : (
          <Table head={['Product', 'Seller', 'Price', 'Sold', 'Status', '']}>
            {items.map((p) => (
              <tr key={p.id} className="hover:bg-page">
                <td className="px-4 py-3">
                  <Link href={`/data/products/${p.id}`} className="font-medium text-ink hover:text-navy hover:underline">{p.title}</Link>
                  <div className="text-xs text-muted">{kind(p)}</div>
                  {p.reviewNote && p.status === 'rejected' && <div className="mt-1 text-xs text-bad">Note: {p.reviewNote}</div>}
                </td>
                <td className="px-4 py-3"><Link href={`/therapists/${p.sellerId}`} className="text-ink hover:text-navy hover:underline">{p.sellerName}</Link></td>
                <td className="px-4 py-3 tabular-nums text-ink">{money(p.price)}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{p.sold}{p.seatsLeft !== null && <span className="text-muted"> · {p.seatsLeft} seats left</span>}</td>
                <td className="px-4 py-3"><Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge></td>
                <td className="px-4 py-3 text-right">
                  {(p.status === 'pending' || p.status === 'rejected') && (
                    <div className="flex flex-wrap justify-end gap-2">
                      <ActionButton action={approveProductAction.bind(null, p.id)} variant="primary">Approve</ActionButton>
                      {p.status === 'pending' && <ReasonAction action={rejectProductAction.bind(null, p.id)} label="Request changes" title="What should the seller change?" placeholder="e.g. Add the workshop agenda and who it is for" submitLabel="Send to seller" required />}
                    </div>
                  )}
                  {p.status === 'published' && <ActionButton action={setProductPublished.bind(null, p.id, false)} variant="ghost" confirm="Hide from clients?">Hide</ActionButton>}
                  {p.status === 'hidden' && <ActionButton action={setProductPublished.bind(null, p.id, true)} variant="ghost">List again</ActionButton>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
