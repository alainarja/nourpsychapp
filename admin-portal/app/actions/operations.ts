'use server';

import { refresh } from 'next/cache';
import { runAction, type ActionState } from '@/lib/admin/run-action';
import { cancelAppointment, completeAppointment, rescheduleAppointment } from '@/lib/services/appointments';
import { sendBroadcast, type Audience } from '@/lib/services/broadcasts';
import { ServiceError } from '@/lib/services/common';
import { closeReport, editReviewReply, setReviewHidden, type ReportAction } from '@/lib/services/moderation';
import {
  recordPayment, removePaymentRecord, type PaymentInput,
  approveRefundRequest, createPayout, declineRefundRequest, markPayoutFailed, markPayoutPaid, refundPayment,
} from '@/lib/services/money';

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const checked = (form: FormData, name: string) => form.getAll(name).at(-1) === 'true';
const amount = (form: FormData, name = 'amount') => {
  const raw = text(form, name);
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) throw new ServiceError('Enter an amount.', { [name]: 'Enter a number' });
  return n;
};
const done = (result: ActionState) => {
  if (result.ok) refresh();
  return result;
};

// ── Appointments ────────────────────────────────────────────────────────────

export async function cancelAppointmentAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    const r = await cancelAppointment(db, actor, id, { reason: text(form, 'reason'), refund: checked(form, 'refund') ? 'full' : 'none' });
    const extra = r.refunded ? ` $${r.refunded} refunded.` : r.coverageReturned ? ' The session went back to the employer plan.' : '';
    return { message: `Cancelled. Both people were notified.${extra}` };
  }));
}

export async function rescheduleAppointmentAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await rescheduleAppointment(db, actor, id, { date: text(form, 'date'), time: text(form, 'time') });
    return { message: 'Moved. Both people were notified; the payment is unchanged.' };
  }));
}

export async function completeAppointmentAction(id: string): Promise<ActionState> {
  return done(await runAction(undefined, async (db, actor) => {
    await completeAppointment(db, actor, id);
    return { message: 'Marked as completed.' };
  }));
}

// ── Payments received (offline) ───────────────────────────────────────────

export async function recordPaymentAction(kind: 'session' | 'order', id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    const r = await recordPayment(db, actor, {
      kind, targetId: id, amount: amount(form), method: text(form, 'method') as PaymentInput['method'],
      receivedBy: text(form, 'receivedBy') === 'therapist' ? 'therapist' : 'platform', receivedOn: text(form, 'receivedOn'), note: text(form, 'note'),
    });
    return { message: `$${r.amount} recorded.` };
  }));
}

export async function removePaymentAction(id: string): Promise<ActionState> {
  return done(await runAction(undefined, async (db, actor) => {
    await removePaymentRecord(db, actor, id);
    return { message: 'Removed.' };
  }));
}

// ── Refunds ─────────────────────────────────────────────────────────────────

export async function refundAction(kind: 'session' | 'order', id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    const refund = await refundPayment(db, actor, { kind, targetId: id, amount: amount(form), reason: text(form, 'reason'), paidBy: text(form, 'paidBy') === 'therapist' ? 'therapist' : 'platform' });
    return { message: `Refund of $${refund.amount} recorded and the client was notified.` };
  }));
}

export async function approveRefundAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await approveRefundRequest(db, actor, id, { amount: amount(form), note: text(form, 'note') });
    return { message: 'Approved and refunded. The client was notified.' };
  }));
}

export async function declineRefundAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await declineRefundRequest(db, actor, id, text(form, 'reason'));
    return { message: 'Declined. The client was told why.' };
  }));
}

// ── Payouts ─────────────────────────────────────────────────────────────────

export async function createPayoutAction(proId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    const p = await createPayout(db, actor, proId, amount(form));
    return { message: `Payout of $${p.amount} created. Mark it paid once the transfer is done.` };
  }));
}

export async function markPaidAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await markPayoutPaid(db, actor, id, text(form, 'reason'));
    return { message: 'Marked as paid.' };
  }));
}

export async function markFailedAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await markPayoutFailed(db, actor, id, text(form, 'reason'));
    return { message: 'Marked as failed. The amount is back in their balance.' };
  }));
}

// ── Reviews & reports ───────────────────────────────────────────────────────

export async function hideReviewAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await setReviewHidden(db, actor, id, true, text(form, 'reason'));
    return { message: 'Hidden. The rating was recalculated.' };
  }));
}

export async function restoreReviewAction(id: string): Promise<ActionState> {
  return done(await runAction(undefined, async (db, actor) => {
    await setReviewHidden(db, actor, id, false);
    return { message: 'Visible again.' };
  }));
}

export async function editReplyAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await editReviewReply(db, actor, id, text(form, 'reply'));
    return { message: text(form, 'reply') ? 'Reply saved.' : 'Reply removed.' };
  }));
}

export async function closeReportAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    const outcome = text(form, 'outcome') === 'dismissed' ? 'dismissed' : 'resolved';
    await closeReport(db, actor, id, { outcome, note: text(form, 'note'), action: (text(form, 'action') || 'none') as ReportAction });
    return { message: outcome === 'resolved' ? 'Resolved. The reporter was thanked.' : 'Dismissed. The reporter was told.' };
  }));
}

// ── Notifications ───────────────────────────────────────────────────────────

export async function broadcastAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    const audience = text(form, 'audience') as Audience;
    let targetId = audience === 'organization' ? text(form, 'orgId') || undefined : undefined;
    if (audience === 'user') {
      const email = text(form, 'userEmail').toLowerCase();
      const user = email ? await db.collection('users').findOne({ email }) : null;
      if (!user) throw new ServiceError('No account with that email.', { userEmail: email ? 'Not found' : 'Required' });
      targetId = String(user._id);
    }
    const email = checked(form, 'email');
    const r = await sendBroadcast(db, actor, { audience, targetId, title: text(form, 'title'), body: text(form, 'body'), link: text(form, 'link') || null, email });
    return { message: `Sent to ${r.recipients} ${r.recipients === 1 ? 'person' : 'people'}${email ? ` (${r.emailed} emailed)` : ''}.` };
  }));
}
