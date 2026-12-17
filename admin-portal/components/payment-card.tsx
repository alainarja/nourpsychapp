// Payment panel for a session or an order: what is due, what was received (offline), refunds.
import { recordPaymentAction, refundAction, removePaymentAction } from '@/app/actions/operations';
import { InlineForm } from './ops-forms';
import { METHOD_LABEL, PAYMENT_STATUS } from './ops-ui';
import { ActionButton } from './people-forms';
import { Badge, Card, dateTime, money, shortDate } from './ui';

type State = { due: number; received: number; refunded: number; outstanding: number; refundable: number; status: string };
type Rec = { id: string; amount: number; method: string; receivedBy: string; receivedOn: string; note?: string; recordedByName: string };
type Refund = { id: string; amount: number; createdAt: string; reason: string; paidBy?: string };

const today = () => new Date().toISOString().slice(0, 10);

export function PaymentCard({ kind, id, pay, records, refunds, coveredBy }: {
  kind: 'session' | 'order'; id: string; pay: State; records: Rec[]; refunds: Refund[]; coveredBy?: string | null;
}) {
  const s = PAYMENT_STATUS[pay.status];
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-ink">Payment</h2>
        <Badge tone={s?.tone}>{s?.label ?? pay.status}</Badge>
      </div>
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Due from the client</dt><dd className="tabular-nums text-ink">{coveredBy ? `${money(0)} (employer)` : money(pay.due)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Received</dt><dd className="tabular-nums text-ink">{money(pay.received)}</dd></div>
        {pay.outstanding > 0 && <div className="flex justify-between"><dt className="text-muted">Still due</dt><dd className="font-medium tabular-nums text-bad">{money(pay.outstanding)}</dd></div>}
        {pay.refunded > 0 && <div className="flex justify-between"><dt className="text-muted">Given back</dt><dd className="tabular-nums text-ink">{money(pay.refunded)}</dd></div>}
      </dl>

      {records.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line text-xs">
          {records.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-2 py-2">
              <span className="text-muted">
                <span className="font-medium text-ink">{money(r.amount)}</span> · {METHOD_LABEL[r.method] ?? r.method} · {shortDate(r.receivedOn)}
                <span className="block">Received by {r.receivedBy === 'therapist' ? 'the therapist' : 'Shift & Thrive'} · recorded by {r.recordedByName}{r.note && ` · ${r.note}`}</span>
              </span>
              <ActionButton action={removePaymentAction.bind(null, r.id)} variant="ghost" confirm="Remove?">Remove</ActionButton>
            </li>
          ))}
        </ul>
      )}
      {refunds.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-line pt-2 text-xs text-muted">
          {refunds.map((r) => <li key={r.id}>Given back {money(r.amount)} by {r.paidBy === 'therapist' ? 'the therapist' : 'Shift & Thrive'} · {dateTime(r.createdAt)} · {r.reason}</li>)}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-start gap-2">
        {pay.outstanding > 0 && (
          <InlineForm
            prefix={`pay-${kind}`} label="Record payment…" variant="primary" submitLabel="Record" action={recordPaymentAction.bind(null, kind, id)}
            fields={[
              { name: 'amount', label: 'Amount received', type: 'number', required: true, defaultValue: String(pay.outstanding), hint: `${money(pay.outstanding)} still due`, min: '0' },
              { name: 'method', label: 'How', options: Object.entries(METHOD_LABEL).map(([value, label]) => ({ value, label })), defaultValue: 'cash' },
              { name: 'receivedBy', label: 'Received by', options: [{ value: 'platform', label: 'Shift & Thrive' }, { value: 'therapist', label: 'The therapist' }], defaultValue: 'platform', hint: 'If the therapist was paid directly, they owe the platform its commission.' },
              { name: 'receivedOn', label: 'Date', type: 'date', defaultValue: today() },
              { name: 'note', label: 'Note (optional)', placeholder: 'e.g. transfer reference' },
            ]}
          />
        )}
        {pay.refundable > 0 && (
          <InlineForm
            prefix={`refund-${kind}`} label="Give money back…" submitLabel="Record refund" submitVariant="danger" action={refundAction.bind(null, kind, id)}
            fields={[
              { name: 'amount', label: 'Amount', type: 'number', required: true, defaultValue: String(pay.refundable), hint: `Up to ${money(pay.refundable)}`, min: '0' },
              { name: 'paidBy', label: 'Given back by', options: [{ value: 'platform', label: 'Shift & Thrive' }, { value: 'therapist', label: 'The therapist' }], defaultValue: 'platform' },
              { name: 'reason', label: 'Reason', textarea: true, required: true },
            ]}
            intro="Record money handed back to the client (cash or transfer). The client is notified."
          />
        )}
      </div>
    </Card>
  );
}
