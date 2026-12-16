import Link from 'next/link';
import { Suspense } from 'react';
import { setProductPublished } from '@/app/actions/content';
import { ActionButton } from '@/components/people-forms';
import { one, SearchBox, Table, Tabs, type Search } from '@/components/people-ui';
import { Badge, Card, EmptyState, LinkButton, PageHeader, Skeleton, money, shortDate } from '@/components/ui';
import { listProducts, type ProductRow } from '@/lib/admin/content';

export const metadata = { title: 'Marketplace' };

export default function MarketplacePage({ searchParams }: PageProps<'/marketplace'>) {
  return (
    <>
      <PageHeader
        title="Marketplace"
        description="Workshops and digital resources sold by therapists. Hide anything that shouldn't be listed; edit details from the product page."
        actions={<LinkButton href="/data/products/new">Add product</LinkButton>}
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Products searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const STATUS: Record<ProductRow['status'], { label: string; tone: 'ok' | 'neutral' | 'warn' }> = {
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
  const items = await listProducts({ category, status, q });
  const href = (changes: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ category, status, q, ...changes }).filter(([, v]) => v));
    return `/marketplace${p.size ? `?${p}` : ''}`;
  };
  return (
    <>
      <Tabs items={[['', 'All'], ['workshop', 'Workshops'], ['resource', 'Resources']].map(([v, label]) => ({ href: href({ category: v }), label, active: category === v }))} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
          <SearchBox action="/marketplace" q={q} placeholder="Search titles" hidden={{ category, status }} />
          <div className="flex gap-1 text-sm">
            {[['', 'Any status'], ['published', 'Listed'], ['hidden', 'Hidden'], ['past', 'Date passed']].map(([v, label]) => (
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
                </td>
                <td className="px-4 py-3"><Link href={`/therapists/${p.sellerId}`} className="text-ink hover:text-navy hover:underline">{p.sellerName}</Link></td>
                <td className="px-4 py-3 tabular-nums text-ink">{money(p.price)}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{p.sold}{p.seatsLeft !== null && <span className="text-muted"> · {p.seatsLeft} seats left</span>}</td>
                <td className="px-4 py-3"><Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge></td>
                <td className="px-4 py-3 text-right">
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
