import Link from 'next/link';
import { Suspense } from 'react';
import { MoneyTabs, PAYMENT_STATUS } from '@/components/ops-ui';
import { one, SearchBox, Table, type Search } from '@/components/people-ui';
import { Badge, Card, EmptyState, money, Notice, PageHeader, shortDate, Skeleton } from '@/components/ui';
import { listPayments } from '@/lib/admin/operations';

export const metadata = { title: 'Payments' };

export default function MoneyPage({ searchParams }: PageProps<'/money'>) {
  return (
    <>
      <PageHeader title="Money" description="What clients owe and paid, money given back, and payouts to therapists." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Payments searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Payments({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const kind = one(sp.kind);
  const status = one(sp.status);
  const q = one(sp.q);
  const { items, total, totals } = await listPayments({ kind, status, q });
  const href = (changes: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ kind, status, q, ...changes }).filter(([, v]) => v));
    return `/money${p.size ? `?${p}` : ''}`;
  };
  const pill = (active: boolean) => (active ? 'rounded-lg bg-navy-soft px-2.5 py-1 font-medium text-navy' : 'rounded-lg px-2.5 py-1 text-muted hover:text-ink');
  return (
    <>
      <MoneyTabs active="payments" />
      <Notice>Payments are offline (cash, bank transfer). Open a session or order to record money received or given back.</Notice>
      <div className="my-4 grid gap-3 sm:grid-cols-4">
        {([['Due', totals.due], ['Received', totals.received], ['Still due', totals.outstanding], ['Given back', totals.refunded]] as const).map(([l, v]) => (
          <Card key={l} className="p-4"><div className="text-sm text-muted">{l}</div><div className="text-2xl font-semibold tabular-nums text-ink">{money(v)}</div></Card>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
          <SearchBox action="/money" q={q} placeholder="Client or therapist" hidden={{ kind, status }} />
          <div className="flex flex-wrap gap-1 text-sm">
            {[['', 'All'], ['session', 'Sessions'], ['order', 'Marketplace']].map(([v, l]) => <Link key={v} href={href({ kind: v })} className={pill(kind === v)}>{l}</Link>)}
            <span className="mx-1 border-l border-line" />
            {[['', 'Any'], ['unpaid', 'Not paid'], ['partially_paid', 'Partially paid'], ['paid', 'Paid']].map(([v, l]) => <Link key={v} href={href({ status: v })} className={pill(status === v)}>{l}</Link>)}
          </div>
        </div>
        {items.length === 0 ? <EmptyState title="No payments here" /> : (
          <Table head={['Date', 'For', 'Client', 'Therapist', 'Received / due', 'Status']}>
            {items.map((p) => (
              <tr key={`${p.kind}-${p.id}`} className="hover:bg-page">
                <td className="px-4 py-3 whitespace-nowrap text-muted">{shortDate(p.date)}</td>
                <td className="px-4 py-3"><Link href={p.href} className="text-ink hover:text-navy hover:underline">{p.label}</Link></td>
                <td className="px-4 py-3 text-ink">{p.payer}</td>
                <td className="px-4 py-3 text-ink">{p.payee}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{money(p.received)} / {money(p.due)}{p.refunded > 0 && <span className="text-xs text-muted"> ({money(p.refunded)} given back)</span>}</td>
                <td className="px-4 py-3"><Badge tone={PAYMENT_STATUS[p.status]?.tone}>{PAYMENT_STATUS[p.status]?.label ?? p.status}</Badge></td>
              </tr>
            ))}
          </Table>
        )}
        {total > items.length && <p className="border-t border-line p-3 text-sm text-muted">Showing the latest {items.length} of {total}. Search to narrow it down.</p>}
      </Card>
    </>
  );
}
