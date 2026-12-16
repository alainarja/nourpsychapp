import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { refundAction } from '@/app/actions/operations';
import { InlineForm } from '@/components/ops-forms';
import { PAYMENT_STATUS } from '@/components/ops-ui';
import { HistoryCard } from '@/components/people-ui';
import { Badge, Card, dateTime, money, Notice, PageHeader, Skeleton } from '@/components/ui';
import { getOrder } from '@/lib/admin/operations';

export const metadata = { title: 'Order' };

export default function OrderPage({ params }: PageProps<'/money/orders/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Order params={params} />
    </Suspense>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex gap-3 py-1.5 text-sm"><dt className="w-32 shrink-0 text-muted">{label}</dt><dd className="text-ink">{children}</dd></div>;
}

async function Order({ params }: { params: Promise<{ id: string }> }) {
  const data = await getOrder(decodeURIComponent((await params).id));
  if (!data) notFound();
  const { order: o, product, buyer, seller, refunds, requests, paid, refundable } = data;
  const status = o.status ?? 'paid';
  const open = requests.find((r) => r.status === 'open');
  return (
    <>
      <PageHeader title={product?.title ?? 'Deleted product'} description={<span className="inline-flex items-center gap-2">Order {o.id} <Badge tone={PAYMENT_STATUS[status]?.tone}>{PAYMENT_STATUS[status]?.label ?? status}</Badge></span>} back={{ href: '/money', label: 'Money' }} />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {open && <Notice tone="bad">The buyer asked for a refund: “{open.reason}”. <Link href="/money/refunds" className="underline">Handle it in Refund requests</Link>.</Notice>}
          <Card className="p-5">
            <dl className="divide-y divide-line">
              <Row label="Buyer">{buyer ? <Link href={`/clients/${o.buyerId}`} className="text-navy hover:underline">{buyer.name}</Link> : 'Deleted account'}</Row>
              <Row label="Seller">{seller ? <Link href={`/therapists/${o.sellerId}`} className="text-navy hover:underline">{seller.name}</Link> : 'Deleted account'}</Row>
              <Row label="Bought">{dateTime(o.createdAt)}</Row>
              <Row label="Price">{money(o.price)}</Row>
              <Row label="Paid">{money(paid)}</Row>
              <Row label="Refunded">{money(o.refunded ?? 0)}</Row>
            </dl>
            {refunds.length > 0 && <ul className="mt-3 space-y-1 text-xs text-muted">{refunds.map((r) => <li key={r.id}>{money(r.amount)} · {dateTime(r.createdAt)} · {r.reason}</li>)}</ul>}
            {refundable > 0 && (
              <div className="mt-4">
                <InlineForm prefix="refund" label="Refund…" submitLabel="Record refund" action={refundAction.bind(null, 'order', o.id)}
                  fields={[{ name: 'amount', label: 'Amount', type: 'number', required: true, defaultValue: String(refundable), hint: `Up to ${money(refundable)}`, min: '0' }, { name: 'reason', label: 'Reason', textarea: true, required: true }]}
                  intro="Records the refund and tells the buyer. Send the money back through the payment provider." />
              </div>
            )}
          </Card>
        </div>
        <HistoryCard collection="orders" recordId={o.id} />
      </div>
    </>
  );
}
