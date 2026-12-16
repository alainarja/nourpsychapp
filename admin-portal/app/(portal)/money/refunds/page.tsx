import Link from 'next/link';
import { Suspense } from 'react';
import { approveRefundAction, declineRefundAction } from '@/app/actions/operations';
import { InlineForm } from '@/components/ops-forms';
import { MoneyTabs } from '@/components/ops-ui';
import { one, type Search } from '@/components/people-ui';
import { Badge, Card, dateTime, EmptyState, money, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { listRefundRequests } from '@/lib/admin/operations';

export const metadata = { title: 'Refund requests' };

export default function RefundsPage({ searchParams }: PageProps<'/money/refunds'>) {
  return (
    <>
      <PageHeader title="Money" description="What clients paid, refunds, and payouts to therapists." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Requests({ searchParams }: { searchParams: Promise<Search> }) {
  const status = one((await searchParams).status) || 'open';
  const { items } = await listRefundRequests(status);
  return (
    <>
      <MoneyTabs active="refunds" />
      <div className="mb-3 flex gap-1 text-sm">
        {[['open', 'Open'], ['approved', 'Approved'], ['declined', 'Declined'], ['all', 'All']].map(([v, l]) => (
          <Link key={v} href={`/money/refunds?status=${v}`} className={status === v ? 'rounded-lg bg-navy-soft px-2.5 py-1 font-medium text-navy' : 'rounded-lg px-2.5 py-1 text-muted hover:text-ink'}>{l}</Link>
        ))}
      </div>
      {items.length === 0 ? <Card><EmptyState title={status === 'open' ? 'No refund requests waiting' : 'Nothing here'} /></Card> : (
        <div className="space-y-3">
          {items.map((r) => (
            <Card key={r.id} className={r.status === 'open' ? 'border-warn p-4' : 'p-4'}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/clients/${r.userId}`} className="font-medium text-ink hover:text-navy hover:underline">{r.user?.name ?? 'Deleted account'}</Link>
                    <span className="text-sm text-muted">asked {dateTime(r.createdAt)}</span>
                    <Badge tone={toneFor(r.status === 'open' ? 'pending' : r.status === 'approved' ? 'paid' : 'rejected')}>{r.status}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink">For <Link href={r.href} className="text-navy hover:underline">{r.label}</Link> · paid {money(r.paid)}{r.available < r.paid && ` · ${money(r.available)} left to refund`}</p>
                  <blockquote className="mt-2 border-l-2 border-tan pl-3 text-sm text-ink">“{r.reason}”</blockquote>
                  {r.decisionNote && <p className="mt-2 text-sm text-muted">Decision: {r.decisionNote}</p>}
                </div>
                {r.status === 'open' && (
                  <div className="flex flex-wrap items-start gap-2">
                    <InlineForm
                      prefix={`approve-${r.id}`} label="Approve…" variant="primary" submitLabel="Approve and refund" action={approveRefundAction.bind(null, r.id)}
                      fields={[{ name: 'amount', label: 'Refund amount', type: 'number', required: true, defaultValue: String(r.available), hint: `Up to ${money(r.available)}`, min: '0' }, { name: 'note', label: 'Note to the client (optional)', textarea: true }]}
                      intro="Records the refund and tells the client. Send the money back through the payment provider."
                    />
                    <InlineForm
                      prefix={`decline-${r.id}`} label="Decline…" submitVariant="danger" submitLabel="Decline" action={declineRefundAction.bind(null, r.id)}
                      fields={[{ name: 'reason', label: 'Why (the client sees this)', textarea: true, required: true }]}
                    />
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
