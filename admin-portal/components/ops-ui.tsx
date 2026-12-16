// Server components shared by the operations pages.
import { getDb } from '@/lib/db/client';
import { Tabs } from './people-ui';

export async function MoneyTabs({ active }: { active: 'payments' | 'refunds' | 'payouts' }) {
  const db = await getDb();
  const open = await db.collection('refundRequests').countDocuments({ status: 'open' });
  return (
    <Tabs items={[
      { href: '/money', label: 'Payments', active: active === 'payments' },
      { href: '/money/refunds', label: 'Refund requests', count: open || undefined, active: active === 'refunds' },
      { href: '/money/payouts', label: 'Payouts', active: active === 'payouts' },
    ]} />
  );
}

export const PAYMENT_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  paid: { label: 'Paid', tone: 'ok' },
  partially_refunded: { label: 'Part refunded', tone: 'warn' },
  refunded: { label: 'Refunded', tone: 'bad' },
};
