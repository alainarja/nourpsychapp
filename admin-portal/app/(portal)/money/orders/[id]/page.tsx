import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PaymentCard } from '@/components/payment-card';
import { HistoryCard } from '@/components/people-ui';
import { Card, dateTime, money, Notice, PageHeader, Skeleton } from '@/components/ui';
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
  const { order: o, product, buyer, seller, refunds, requests, pay, records } = data;
  const open = requests.find((r) => r.status === 'open');
  return (
    <>
      <PageHeader title={product?.title ?? 'Deleted product'} description={`Order ${o.id}`} back={{ href: '/money', label: 'Money' }} />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {open && <Notice tone="bad">The buyer asked for a refund: “{open.reason}”. <Link href="/money/refunds" className="underline">Handle it in Refund requests</Link>.</Notice>}
          <Card className="p-5">
            <dl className="divide-y divide-line">
              <Row label="Buyer">{buyer ? <Link href={`/clients/${o.buyerId}`} className="text-navy hover:underline">{buyer.name}</Link> : 'Deleted account'}</Row>
              <Row label="Seller">{seller ? <Link href={`/therapists/${o.sellerId}`} className="text-navy hover:underline">{seller.name}</Link> : 'Deleted account'}</Row>
              <Row label="Bought">{dateTime(o.createdAt)}</Row>
              <Row label="Price">{money(o.price)}</Row>
            </dl>
          </Card>
          <HistoryCard collection="orders" recordId={o.id} />
        </div>
        <PaymentCard kind="order" id={o.id} pay={pay} records={records} refunds={refunds} />
      </div>
    </>
  );
}
