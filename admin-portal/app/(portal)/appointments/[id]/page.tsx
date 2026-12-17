import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { cancelAppointmentAction, completeAppointmentAction, rescheduleAppointmentAction } from '@/app/actions/operations';
import { PaymentCard } from '@/components/payment-card';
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
  const { appointment: a, pro, client, pay, records, refunds, requests, coveredBy, isPast } = data;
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
                  checks={pay.refundable > 0 ? [{ name: 'refund', label: `Give back what the client paid (${money(pay.refundable)})`, defaultChecked: true }] : []}
                  intro={coveredBy ? `Paid by ${coveredBy.name}: the session goes back to the member’s employer plan.` : undefined}
                />
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <PaymentCard kind="session" id={a.id} pay={pay} records={records} refunds={refunds} coveredBy={coveredBy?.name} />
          {coveredBy && <p className="text-sm text-muted">Covered by <Link href={`/organizations/${coveredBy.id}`} className="text-navy hover:underline">{coveredBy.name}</Link>.</p>}
          <HistoryCard collection="appointments" recordId={a.id} />
        </div>
      </div>
    </>
  );
}
