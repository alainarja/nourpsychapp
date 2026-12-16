import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { cancelAppointmentAction, completeAppointmentAction, refundAction, rescheduleAppointmentAction } from '@/app/actions/operations';
import { InlineForm } from '@/components/ops-forms';
import { ActionButton } from '@/components/people-forms';
import { HistoryCard } from '@/components/people-ui';
import { Badge, Card, dateTime, money, Notice, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { getAppointment } from '@/lib/admin/operations';

export const metadata = { title: 'Appointment' };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default function AppointmentPage({ params }: PageProps<'/appointments/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem]" />}>
      <Appointment params={params} />
    </Suspense>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex gap-3 py-1.5 text-sm"><dt className="w-36 shrink-0 text-muted">{label}</dt><dd className="min-w-0 text-ink">{children}</dd></div>;
}

async function Appointment({ params }: { params: Promise<{ id: string }> }) {
  const id = decode((await params).id);
  const data = await getAppointment(id);
  if (!data) notFound();
  const { appointment: a, pro, client, paid, refundable, refunds, requests, coveredBy, isPast } = data;
  const booked = a.status === 'booked';
  const openRequest = requests.find((r) => r.status === 'open');

  return (
    <>
      <PageHeader
        title={`${dayLabel(a.date)} · ${a.time}`}
        description={<span className="inline-flex flex-wrap items-center gap-2">{a.type} <Badge tone={toneFor(a.status)}>{a.status}</Badge></span>}
        back={{ href: '/appointments', label: 'Appointments' }}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          {booked && isPast && <Notice tone="bad">This session’s date has passed but it is still booked. Mark it completed, or cancel it if it didn’t happen.</Notice>}
          {openRequest && <Notice tone="bad">The client asked for a refund: “{openRequest.reason}”. <Link href="/money/refunds" className="underline">Handle it in Refund requests</Link>.</Notice>}
          <Card className="p-5">
            <dl className="divide-y divide-line">
              <Row label="Therapist">{pro ? <Link href={`/therapists/${a.proId}`} className="text-navy hover:underline">{pro.name}</Link> : 'Deleted account'}</Row>
              <Row label="Client">{client ? <Link href={`/clients/${a.clientId}`} className="text-navy hover:underline">{client.name}</Link> : 'Deleted account'}</Row>
              <Row label="Mode"><span className="capitalize">{a.mode}</span></Row>
              <Row label="Session price">{money(a.price)}</Row>
              {a.rescheduledFrom && <Row label="Moved from">{dayLabel(a.rescheduledFrom.date)} · {a.rescheduledFrom.time}</Row>}
              {a.status === 'cancelled' && <Row label="Cancelled">{a.cancelledBy ? `by ${a.cancelledBy === 'pro' ? 'the therapist' : a.cancelledBy === 'client' ? 'the client' : 'an admin'}` : ''}{a.cancelledAt ? ` · ${dateTime(a.cancelledAt)}` : ''}{a.cancelReason ? ` · ${a.cancelReason}` : ''}</Row>}
              {a.completedAt && <Row label="Completed">{dateTime(a.completedAt)}</Row>}
            </dl>
          </Card>

          {booked && (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold text-ink">Actions</h2>
              <div className="flex flex-wrap items-start gap-3">
                {isPast || data.isToday ? <ActionButton action={completeAppointmentAction.bind(null, a.id)} variant="primary">Mark completed</ActionButton> : null}
                <InlineForm
                  prefix="move" label="Reschedule" submitLabel="Move session" action={rescheduleAppointmentAction.bind(null, a.id)}
                  intro="The payment stays with the session. Both people get one notification."
                  fields={[{ name: 'date', label: 'New date', type: 'date', required: true, defaultValue: a.date }, { name: 'time', label: 'New time', type: 'time', required: true, defaultValue: a.time, step: '900' }]}
                />
                <InlineForm
                  prefix="cancel" label="Cancel session" variant="danger" submitVariant="danger" submitLabel="Cancel session" action={cancelAppointmentAction.bind(null, a.id)}
                  fields={[{ name: 'reason', label: 'Reason (both people see it)', textarea: true, required: true, placeholder: 'e.g. The therapist is unwell' }]}
                  checks={coveredBy ? [] : [{ name: 'refund', label: `Refund the client in full (${money(refundable)})`, defaultChecked: refundable > 0 }]}
                  intro={coveredBy ? `Paid by ${coveredBy.name}: the session goes back to the member’s employer plan.` : undefined}
                />
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-4">
            <h2 className="mb-2 font-semibold text-ink">Payment</h2>
            <dl className="divide-y divide-line">
              {coveredBy && <Row label="Covered by"><Link href={`/organizations/${coveredBy.id}`} className="text-navy hover:underline">{coveredBy.name}</Link></Row>}
              <Row label="Client paid">{money(paid)}{a.payment?.brand && <span className="text-muted"> · {a.payment.brand} •••• {a.payment.last4}</span>}</Row>
              {a.payment?.promo && <Row label="Promo">{a.payment.promo} (−{money(a.payment.discount)})</Row>}
              {!a.payment && a.paymentStatus !== 'unpaid' && <Row label="Note"><span className="text-muted">Demo session: no checkout record, counted as paid at the session price.</span></Row>}
              <Row label="Refunded">{money(a.refunded ?? 0)}</Row>
            </dl>
            {refunds.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {refunds.map((r) => <li key={r.id}>{money(r.amount)} · {dateTime(r.createdAt)} · {r.reason}</li>)}
              </ul>
            )}
            {refundable > 0 && (
              <div className="mt-3">
                <InlineForm
                  prefix="refund" label="Refund…" submitLabel="Record refund" action={refundAction.bind(null, 'session', a.id)}
                  fields={[{ name: 'amount', label: 'Amount', type: 'number', required: true, defaultValue: String(refundable), hint: `Up to ${money(refundable)}`, min: '0' }, { name: 'reason', label: 'Reason', textarea: true, required: true }]}
                  intro="No payment provider is connected yet: this records the refund and tells the client. Send the money back yourself."
                />
              </div>
            )}
          </Card>
          <HistoryCard collection="appointments" recordId={a.id} />
        </div>
      </div>
    </>
  );
}
