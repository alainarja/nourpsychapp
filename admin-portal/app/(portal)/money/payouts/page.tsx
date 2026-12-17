import Link from 'next/link';
import { Suspense } from 'react';
import { createPayoutAction, markFailedAction, markPaidAction } from '@/app/actions/operations';
import { InlineForm } from '@/components/ops-forms';
import { MoneyTabs } from '@/components/ops-ui';
import { Table } from '@/components/people-ui';
import { Badge, Card, EmptyState, money, PageHeader, shortDate, Skeleton, toneFor } from '@/components/ui';
import { listPayoutOverview } from '@/lib/admin/operations';

export const metadata = { title: 'Payouts' };

const pct = (r: number | null) => (r === null ? 'TBC' : `${Math.round(r * 1000) / 10}%`);

export default function PayoutsPage() {
  return (
    <>
      <PageHeader title="Money" description="What clients paid, refunds, and payouts to therapists." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Payouts />
      </Suspense>
    </>
  );
}

async function Payouts() {
  const { balances, payouts } = await listPayoutOverview();
  const processing = payouts.filter((p) => p.status === 'processing');
  return (
    <>
      <MoneyTabs active="payouts" />
      <p className="mb-4 text-sm text-muted">
        Balance = the therapist’s share of money collected (completed sessions and sales, after refunds and commission), minus what they collected themselves, minus payouts.
        A negative balance means the therapist collected the money directly and owes the platform its commission.
        Commission rates are set in <Link href="/settings" className="text-navy hover:underline">Settings</Link> or on a therapist’s page.
      </p>

      {processing.length > 0 && (
        <Card className="mb-6 border-warn">
          <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">In progress</h2>
          <ul className="divide-y divide-line">
            {processing.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="text-sm">
                  <span className="font-medium text-ink">{money(p.amount)}</span> to <Link href={`/therapists/${p.proId}`} className="text-navy hover:underline">{p.proName}</Link>
                  <div className="text-xs text-muted">Created {shortDate(p.createdAt)}{p.ibanLast4 && ` · account ending ${p.ibanLast4}`}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <InlineForm prefix={`paid-${p.id}`} label="Mark paid…" variant="primary" submitLabel="Mark paid" action={markPaidAction.bind(null, p.id)}
                    fields={[{ name: 'reason', label: 'Transfer reference (optional)' }]} />
                  <InlineForm prefix={`fail-${p.id}`} label="Failed…" submitVariant="danger" submitLabel="Mark failed" action={markFailedAction.bind(null, p.id)}
                    fields={[{ name: 'reason', label: 'What went wrong (the therapist sees it)', textarea: true, required: true }]} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mb-6">
        <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">Balances</h2>
        <Table head={['Therapist', 'Sessions (their share)', 'Marketplace (their share)', 'They collected', 'Paid out', 'Balance', '']}>
          {balances.map((b) => (
            <tr key={b.id} className="align-top hover:bg-page">
              <td className="px-4 py-3">
                <Link href={`/therapists/${b.id}`} className="font-medium text-ink hover:text-navy hover:underline">{b.name}</Link>
                <div className="text-xs text-muted">{b.method ? `${b.method.bank} •••• ${b.method.ibanLast4}` : 'No bank account yet'}{b.schedule && ` · ${b.schedule}`}</div>
              </td>
              <td className="px-4 py-3 tabular-nums text-ink">{money(b.earnings.sessions.net)}<div className="text-xs text-muted">{b.earnings.sessions.count} · {pct(b.earnings.sessions.rate)} fee</div></td>
              <td className="px-4 py-3 tabular-nums text-ink">{money(b.earnings.marketplace.net)}<div className="text-xs text-muted">{b.earnings.marketplace.count} · {pct(b.earnings.marketplace.rate)} fee</div></td>
              <td className="px-4 py-3 tabular-nums text-ink">{money(b.earnings.heldByTherapist)}</td>
              <td className="px-4 py-3 tabular-nums text-ink">{money(b.earnings.paidOut)}{b.earnings.processing > 0 && <div className="text-xs text-warn">+{money(b.earnings.processing)} in progress</div>}</td>
              <td className="px-4 py-3 font-semibold tabular-nums text-ink">
                {b.earnings.balance < 0 ? <span className="text-bad">Owes {money(-b.earnings.balance)}</span> : money(b.earnings.balance)}
              </td>
              <td className="px-4 py-3 text-right">
                {b.earnings.balance > 0 && b.method && (
                  <InlineForm prefix={`pay-${b.id}`} label="Pay out…" submitLabel="Create payout" action={createPayoutAction.bind(null, b.id)}
                    fields={[{ name: 'amount', label: 'Amount', type: 'number', required: true, defaultValue: String(b.earnings.balance), hint: `Up to ${money(b.earnings.balance)}`, min: '0' }]}
                    intro="Creates the payout as “processing”. Make the bank transfer, then mark it paid." />
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">History</h2>
        {payouts.length === 0 ? <EmptyState title="No payouts yet" /> : (
          <Table head={['Date', 'Therapist', 'Amount', 'Status', 'Details']}>
            {payouts.map((p) => (
              <tr key={p.id} className="hover:bg-page">
                <td className="px-4 py-3 whitespace-nowrap text-muted">{shortDate(p.createdAt)}</td>
                <td className="px-4 py-3 text-ink">{p.proName}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{money(p.amount)}</td>
                <td className="px-4 py-3"><Badge tone={toneFor(p.status)}>{p.status}</Badge></td>
                <td className="px-4 py-3 text-xs text-muted">{p.paidAt && `Paid ${shortDate(p.paidAt)}`}{p.reference && ` · ref ${p.reference}`}{p.failureReason}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
