// Admin operations on sessions. Every change tells the client and the therapist once, and keeps the
// payment attached to the appointment (a reschedule never creates a new charge).
import type { Db } from 'mongodb';
import { repository } from '../db/repository';
import { emails } from '../email/templates';
import type { Doc } from '../schemas';
import { auditedUpdate, getUser, notify, ServiceError, todayKey, type Actor } from './common';
import { emailUser } from './mail';
import { paymentState, refundPayment } from './money';

export type Appointment = Doc<'appointments'>;

const timeLabel = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const slotLabel = (a: { date: string; time: string }) => `${dayLabel(a.date)} at ${timeLabel(a.time)}`;

// Money received for the session and not given back yet.
export const refundableAmount = (a: Appointment) => paymentState(a).refundable;

export async function requireAppointment(db: Db, id: string) {
  const a = await repository(db, 'appointments').get(id);
  if (!a) throw new ServiceError('This appointment no longer exists.');
  return a;
}

// Employer-covered session cancelled: the member gets their session back.
async function returnCoverage(db: Db, a: Appointment) {
  const orgId = a.payment?.coveredBy;
  if (!orgId) return false;
  const member = await db.collection('orgMembers').findOne({ orgId, userId: a.clientId });
  if (!member) return false;
  await db.collection('orgMembers').updateOne({ _id: member._id, sessionsUsed: { $gt: 0 } }, { $inc: { sessionsUsed: -1 } });
  return true;
}

export async function cancelAppointment(
  db: Db, actor: Actor, id: string, input: { reason: string; refund: 'full' | 'none' }, { by = 'admin' }: { by?: 'admin' | 'client' | 'pro' } = {},
) {
  const reason = input.reason.trim();
  if (!reason && by !== 'client') throw new ServiceError('Give a reason; the other person will see it.', { reason: 'Required' });
  const a = await requireAppointment(db, id);
  if (a.status !== 'booked') throw new ServiceError(`This session is already ${a.status}.`);
  const updated = await auditedUpdate(db, actor, 'appointments', id, {
    status: 'cancelled', cancelledBy: by, cancelledAt: new Date().toISOString(), ...(reason ? { cancelReason: reason } : {}),
  }, 'appointment.cancelled', 'date');
  const coverageReturned = await returnCoverage(db, a);
  let refunded = 0;
  if (input.refund === 'full' && refundableAmount(a) > 0) {
    refunded = refundableAmount(a);
    await refundPayment(db, actor, { kind: 'session', targetId: id, amount: refunded, reason: `Session cancelled${reason ? `: ${reason}` : ''}` }, { silent: true });
  }
  const [pro, client] = await Promise.all([getUser(db, a.proId), getUser(db, a.clientId)]);
  const when = slotLabel(a);
  const money = refunded ? ` We’ll give back the $${refunded} you paid.` : coverageReturned ? ' The session was returned to your employer plan.' : '';
  const why = reason ? ` ${reason}.` : '';
  if (by === 'client') {
    await notify(db, a.proId, { title: 'Session cancelled', body: `${client?.name ?? 'Your client'} cancelled the session on ${when}.${why}`, type: 'cancellation', link: '/pro/calendar' });
    return { appointment: updated, refunded, coverageReturned };
  }
  const byWho = by === 'pro' ? `by ${pro?.name ?? 'your therapist'}` : 'by Shift & Thrive';
  await notify(db, a.clientId, { title: 'Session cancelled', body: `Your session with ${pro?.name ?? 'your therapist'} on ${when} was cancelled ${byWho}.${why}${money}`, type: 'cancellation', link: '/client/therapy' });
  if (by === 'admin') await notify(db, a.proId, { title: 'Session cancelled', body: `The session with ${client?.name ?? 'your client'} on ${when} was cancelled by Shift & Thrive.${why}`, type: 'cancellation', link: '/pro/calendar' });
  await emailUser(db, a.clientId, (u) => emails.generic('session_cancelled', u.email, 'Your session was cancelled', 'Your session was cancelled',
    [`Hi ${u.name},`, `Your session with ${pro?.name ?? 'your therapist'} on ${when} was cancelled ${byWho}.`, ...(reason ? [`Reason: ${reason}`] : []), ...(money ? [money.trim()] : []), 'You can book another time in the app.']));
  return { appointment: updated, refunded, coverageReturned };
}

export async function rescheduleAppointment(
  db: Db, actor: Actor, id: string, input: { date: string; time: string }, { by = 'admin' }: { by?: 'admin' | 'client' | 'pro' } = {},
) {
  const a = await requireAppointment(db, id);
  if (a.status !== 'booked') throw new ServiceError('Only upcoming sessions can be moved.');
  const errors: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors.date = 'Pick a date';
  else if (input.date < todayKey()) errors.date = 'Must be today or later';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) errors.time = 'Pick a time';
  if (Object.keys(errors).length) throw new ServiceError('Please fix the highlighted fields.', errors);
  if (a.date === input.date && a.time === input.time) throw new ServiceError('That is the current time.', { time: 'Unchanged' });
  const clash = await db.collection('appointments').findOne({ _id: { $ne: id } as never, proId: a.proId, date: input.date, time: input.time, status: { $ne: 'cancelled' } });
  if (clash) throw new ServiceError('The therapist already has a session at that time.', { time: 'Taken' });

  const from = { date: a.date, time: a.time };
  const updated = await auditedUpdate(db, actor, 'appointments', id, { date: input.date, time: input.time, rescheduledFrom: from }, 'appointment.rescheduled', 'date');
  const [pro, client] = await Promise.all([getUser(db, a.proId), getUser(db, a.clientId)]);
  const body = `${slotLabel(from)} → ${slotLabel(input)}. Your payment stays the same.`;
  if (by !== 'client') await notify(db, a.clientId, { title: 'Session rescheduled', body: `With ${pro?.name ?? 'your therapist'}: ${body}`, type: 'booking', link: '/client/therapy' });
  if (by !== 'pro') await notify(db, a.proId, { title: 'Session rescheduled', body: `With ${client?.name ?? 'your client'}: ${slotLabel(from)} → ${slotLabel(input)}.`, type: 'booking', link: '/pro/calendar' });
  return updated;
}

export async function completeAppointment(db: Db, actor: Actor, id: string) {
  const a = await requireAppointment(db, id);
  if (a.status !== 'booked') throw new ServiceError(`This session is already ${a.status}.`);
  if (a.date > todayKey()) throw new ServiceError('This session hasn’t happened yet.');
  return auditedUpdate(db, actor, 'appointments', id, { status: 'completed', completedAt: new Date().toISOString() }, 'appointment.completed', 'date');
}
