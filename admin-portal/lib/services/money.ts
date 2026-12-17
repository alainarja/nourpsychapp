// Offline payments (cash, bank transfer …), refunds given back by hand, refund requests, therapist
// balances and payouts. No card is charged anywhere: every amount here is recorded by a person.
import type { Db } from 'mongodb';
import { recordAudit, diff } from '../audit';
import { repository } from '../db/repository';
import { emails } from '../email/templates';
import type { Doc } from '../schemas';
import { auditedCreate, auditedUpdate, getUser, notify, ServiceError, todayKey, type Actor } from './common';
import { getSettings } from './content';
import { effectiveRate } from './commission';
import { emailUser } from './mail';

const round = (n: number) => Math.round(n * 100) / 100;
export type Kind = 'session' | 'order';
type Payable = { price: number; amountDue?: number; amountReceived?: number; refunded?: number; payment?: { coveredBy?: string | null } | Record<string, unknown> | null };

// What the client owes: the price, or what checkout set (promo, fee); 0 when an employer covers it.
export function amountDue(t: Payable) {
  if (typeof t.amountDue === 'number') return t.amountDue;
  return (t.payment as { coveredBy?: string | null } | null)?.coveredBy ? 0 : t.price;
}
export function paymentStatusFor(due: number, received: number): 'unpaid' | 'partially_paid' | 'paid' {
  if (received >= due) return 'paid';
  return received > 0 ? 'partially_paid' : 'unpaid';
}
export function paymentState(t: Payable) {
  const due = amountDue(t);
  const received = t.amountReceived ?? 0;
  const refunded = t.refunded ?? 0;
  return { due, received, refunded, outstanding: round(Math.max(0, due - received)), refundable: round(Math.max(0, received - refunded)), status: paymentStatusFor(due, received) };
}

async function loadTarget(db: Db, kind: Kind, id: string) {
  if (kind === 'session') {
    const a = await repository(db, 'appointments').get(id);
    if (!a) throw new ServiceError('This session no longer exists.');
    return { kind, id, userId: a.clientId, sellerId: a.proId, state: paymentState(a), label: `Session on ${a.date}` };
  }
  const o = await repository(db, 'orders').get(id);
  if (!o) throw new ServiceError('This order no longer exists.');
  const product = await repository(db, 'products').get(o.productId);
  return { kind, id, userId: o.buyerId, sellerId: o.sellerId, state: paymentState(o), label: product ? `“${product.title}”` : 'Marketplace order' };
}

export async function refundable(db: Db, kind: Kind, id: string) {
  const t = await loadTarget(db, kind, id);
  return { ...t, paid: t.state.received, refunded: t.state.refunded, available: t.state.refundable };
}

const collectionOf = (kind: Kind) => (kind === 'session' ? 'appointments' : 'orders');

// ── Payments received ───────────────────────────────────────────────────────

export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'card_terminal', 'other'] as const;
export type PaymentInput = {
  kind: Kind; targetId: string; amount: number; method: (typeof PAYMENT_METHODS)[number];
  receivedBy: 'platform' | 'therapist'; receivedOn?: string; note?: string;
};

// Records money received and updates the status. A therapist may record payments only for their own
// sessions and sales, and only as money they received themselves.
export async function recordPayment(db: Db, actor: Actor, input: PaymentInput, { asTherapist = false } = {}) {
  const t = await loadTarget(db, input.kind, input.targetId);
  if (asTherapist && t.sellerId !== actor.id) throw new ServiceError('Not your session.');
  const receivedBy = asTherapist ? 'therapist' : input.receivedBy;
  const receivedOn = input.receivedOn || todayKey();
  const amount = round(input.amount);
  const errors: Record<string, string> = {};
  if (!(amount > 0)) errors.amount = 'Must be more than 0';
  else if (amount > t.state.outstanding) errors.amount = t.state.outstanding ? `Only $${t.state.outstanding} is still due` : 'Already fully paid';
  if (!(PAYMENT_METHODS as readonly string[]).includes(input.method)) errors.method = 'Choose how it was paid';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) || receivedOn > todayKey()) errors.receivedOn = 'Today or earlier';
  if (Object.keys(errors).length) throw new ServiceError(errors.amount === 'Already fully paid' ? 'This is already fully paid.' : 'Please fix the highlighted fields.', errors);

  const record = await auditedCreate(db, actor, 'paymentRecords', {
    kind: input.kind, targetId: input.targetId, payerId: t.userId, amount, method: input.method, receivedBy, receivedOn,
    note: input.note?.trim() || undefined, recordedBy: actor.id,
  }, 'payment.recorded', 'amount');
  const received = round(t.state.received + amount);
  await auditedUpdate(db, actor, collectionOf(input.kind), input.targetId, { amountReceived: received, paymentStatus: paymentStatusFor(t.state.due, received) }, undefined, input.kind === 'session' ? 'date' : 'id');
  await notify(db, t.userId, { title: 'Payment received', body: `$${amount} for ${t.label}. Thank you!`, type: 'order', link: null });
  return record;
}

// Corrects a mistake: deletes a payment record and lowers the amount received.
export async function removePaymentRecord(db: Db, actor: Actor, id: string, { asTherapist = false } = {}) {
  const rec = await repository(db, 'paymentRecords').get(id);
  if (!rec) throw new ServiceError('This payment record no longer exists.');
  if (asTherapist && rec.recordedBy !== actor.id) throw new ServiceError('You can only remove payments you recorded.');
  const t = await loadTarget(db, rec.kind, rec.targetId);
  const received = round(t.state.received - rec.amount);
  if (received < t.state.refunded) throw new ServiceError('Part of this money was already refunded; remove the refund first.');
  await repository(db, 'paymentRecords').remove(id);
  await recordAudit(db, { action: 'delete', event: 'payment.removed', actorId: actor.id, actorName: actor.name, collection: 'paymentRecords', recordId: id, summary: `$${rec.amount}`, changes: diff(rec as Record<string, unknown>, null) });
  await auditedUpdate(db, actor, collectionOf(rec.kind), rec.targetId, { amountReceived: received, paymentStatus: paymentStatusFor(t.state.due, received) }, undefined, rec.kind === 'session' ? 'date' : 'id');
}

// ── Refunds ─────────────────────────────────────────────────────────────────

export async function refundPayment(
  db: Db, actor: Actor,
  input: { kind: Kind; targetId: string; amount: number; reason: string; requestId?: string; paidBy?: 'platform' | 'therapist' },
  { silent = false } = {},
) {
  const reason = input.reason.trim();
  const errors: Record<string, string> = {};
  if (!reason) errors.reason = 'Required';
  if (!(input.amount > 0)) errors.amount = 'Must be more than 0';
  const t = await refundable(db, input.kind, input.targetId);
  if (input.amount > t.available) errors.amount = t.available ? `At most $${t.available}` : 'Nothing received to refund';
  if (Object.keys(errors).length) throw new ServiceError(errors.amount && t.available === 0 ? 'This payment has nothing left to refund.' : 'Please fix the highlighted fields.', errors);

  const amount = round(input.amount);
  const refund = await auditedCreate(db, actor, 'refunds', {
    kind: input.kind, targetId: input.targetId, userId: t.userId, amount, reason, paidBy: input.paidBy ?? 'platform', requestId: input.requestId, createdBy: actor.id,
  }, 'refund.issued', 'reason');
  // The payment status keeps showing what was received; the refund is listed next to it.
  await auditedUpdate(db, actor, collectionOf(input.kind), input.targetId, { refunded: round(t.refunded + amount) }, undefined, input.kind === 'session' ? 'date' : 'id');
  if (!silent) {
    await notify(db, t.userId, { title: 'Refund issued', body: `$${amount} for ${t.label}. We’ll be in touch about how you receive it.`, type: 'order', link: null });
  }
  await emailUser(db, t.userId, (u) => emails.generic('refund_issued', u.email, `Refund of $${amount}`, 'Your refund is on its way', [
    `Hi ${u.name},`, `We’re giving back $${amount} for ${t.label}.`, `Reason: ${reason}`, 'We’ll be in touch about how you receive it (cash or bank transfer).',
  ]));
  return refund;
}

// ── Refund requests ─────────────────────────────────────────────────────────

// From the app (Phase 5): the client asks; one open request per payment.
export async function createRefundRequest(db: Db, userId: string, input: { kind: Kind; targetId: string; reason: string }) {
  const t = await refundable(db, input.kind, input.targetId);
  if (t.userId !== userId) throw new ServiceError('Not your payment.');
  if (t.available <= 0) throw new ServiceError('There is nothing to refund on this payment.');
  if (!input.reason.trim()) throw new ServiceError('Tell us why.', { reason: 'Required' });
  if (await db.collection('refundRequests').countDocuments({ targetId: input.targetId, status: 'open' })) {
    throw new ServiceError('You already asked for a refund on this payment. We’ll get back to you soon.');
  }
  return repository(db, 'refundRequests').create({ kind: input.kind, targetId: input.targetId, userId, reason: input.reason.trim(), status: 'open' });
}

export async function approveRefundRequest(db: Db, actor: Actor, id: string, input: { amount: number; note?: string }) {
  const req = await repository(db, 'refundRequests').get(id);
  if (!req) throw new ServiceError('This request no longer exists.');
  if (req.status !== 'open') throw new ServiceError(`Already ${req.status}.`);
  const refund = await refundPayment(db, actor, { kind: req.kind, targetId: req.targetId, amount: input.amount, reason: input.note?.trim() || `Refund request: ${req.reason}`, requestId: id });
  return auditedUpdate(db, actor, 'refundRequests', id, {
    status: 'approved', decidedBy: actor.id, decidedAt: new Date().toISOString(), decisionNote: input.note?.trim() || undefined, refundId: refund.id,
  }, 'refund_request.approved', 'reason');
}

export async function declineRefundRequest(db: Db, actor: Actor, id: string, noteInput: string) {
  const note = noteInput.trim();
  if (!note) throw new ServiceError('Explain why; the client will see it.', { reason: 'Required' });
  const req = await repository(db, 'refundRequests').get(id);
  if (!req) throw new ServiceError('This request no longer exists.');
  if (req.status !== 'open') throw new ServiceError(`Already ${req.status}.`);
  const updated = await auditedUpdate(db, actor, 'refundRequests', id, {
    status: 'declined', decidedBy: actor.id, decidedAt: new Date().toISOString(), decisionNote: note,
  }, 'refund_request.declined', 'reason');
  await notify(db, req.userId, { title: 'Refund request declined', body: note, type: 'order', link: null });
  await emailUser(db, req.userId, (u) => emails.generic('refund_declined', u.email, 'About your refund request', 'About your refund request', [
    `Hi ${u.name},`, 'We looked at your refund request and can’t approve it.', note, 'Reply to this email if you’d like to talk it through.',
  ]));
  return updated;
}

// ── Earnings and payouts ────────────────────────────────────────────────────

type Part = { count: number; collected: number; commission: number; net: number; rate: number | null };
export type Earnings = {
  sessions: Part; marketplace: Part;
  earned: number; // therapist's share of everything collected
  heldByTherapist: number; // collected directly by the therapist (cash at the session …)
  paidOut: number; processing: number;
  balance: number; // > 0: the platform owes the therapist; < 0: the therapist owes the platform its commission
};

// Counts money actually collected (received minus refunds) for completed sessions and all sales.
// Received without a payment record (older data) counts as received by the platform.
export async function therapistEarnings(db: Db, proId: string): Promise<Earnings> {
  const [settings, pro, sessions, orders, payouts] = await Promise.all([
    getSettings(db, 'platform'),
    getUser(db, proId),
    db.collection('appointments').find({ proId, status: 'completed' }, { projection: { amountReceived: 1, refunded: 1 } }).toArray(),
    db.collection('orders').find({ sellerId: proId }, { projection: { amountReceived: 1, refunded: 1 } }).toArray(),
    db.collection('payouts').find({ proId }, { projection: { amount: 1, status: 1 } }).toArray(),
  ]);
  const ids = [...sessions, ...orders].map((r) => r._id);
  const [records, refunds] = await Promise.all([
    db.collection('paymentRecords').find({ targetId: { $in: ids }, receivedBy: 'therapist' }, { projection: { amount: 1 } }).toArray(),
    db.collection('refunds').find({ targetId: { $in: ids }, paidBy: 'therapist' }, { projection: { amount: 1 } }).toArray(),
  ]);
  const part = (rows: Record<string, unknown>[], kind: 'session' | 'marketplace'): Part => {
    const { rate } = effectiveRate(settings, pro as never, kind);
    const collected = round(rows.reduce((s, r) => s + Math.max(0, Number(r.amountReceived ?? 0) - Number(r.refunded ?? 0)), 0));
    const commission = round(collected * (rate ?? 0));
    return { count: rows.length, collected, commission, net: round(collected - commission), rate };
  };
  const s = part(sessions, 'session');
  const m = part(orders, 'marketplace');
  const total = (rows: Record<string, unknown>[]) => round(rows.reduce((t, r) => t + Number(r.amount), 0));
  const heldByTherapist = round(total(records) - total(refunds));
  const sum = (status: string) => total(payouts.filter((p) => p.status === status));
  const earned = round(s.net + m.net);
  const paidOut = sum('paid');
  const processing = sum('processing');
  return { sessions: s, marketplace: m, earned, heldByTherapist, paidOut, processing, balance: round(earned - heldByTherapist - paidOut - processing) };
}

export async function createPayout(db: Db, actor: Actor, proId: string, amountInput: number) {
  const pro = await getUser(db, proId);
  if (!pro || pro.role !== 'pro') throw new ServiceError('Therapist not found.');
  if (!pro.payoutMethod) throw new ServiceError('This therapist has no bank account on file yet.');
  const { balance } = await therapistEarnings(db, proId);
  const amount = round(amountInput);
  if (!(amount > 0)) throw new ServiceError('Enter an amount.', { amount: 'Must be more than 0' });
  if (balance <= 0) throw new ServiceError(balance < 0 ? `The therapist owes the platform $${-balance}; nothing to pay out.` : 'Nothing to pay out.');
  if (amount > balance) throw new ServiceError(`The balance is $${balance}.`, { amount: `At most $${balance}` });
  const payout = await auditedCreate(db, actor, 'payouts', {
    proId, amount, status: 'processing', ibanLast4: pro.payoutMethod.ibanLast4, createdBy: actor.id,
  }, 'payout.created', 'amount');
  await notify(db, proId, { title: 'Payout on its way', body: `$${amount} to your account ending ${pro.payoutMethod.ibanLast4}.`, type: 'system', link: '/pro/earnings' });
  return payout;
}

async function requireProcessing(db: Db, id: string) {
  const p = await repository(db, 'payouts').get(id);
  if (!p) throw new ServiceError('This payout no longer exists.');
  if (p.status !== 'processing') throw new ServiceError(`This payout is already ${p.status}.`);
  return p;
}

export async function markPayoutPaid(db: Db, actor: Actor, id: string, reference: string) {
  const p = await requireProcessing(db, id);
  const updated = await auditedUpdate(db, actor, 'payouts', id, { status: 'paid', paidAt: new Date().toISOString(), reference: reference.trim() || undefined }, 'payout.paid', 'amount');
  await notify(db, p.proId, { title: 'Payout sent', body: `$${p.amount} has been transferred.`, type: 'system', link: '/pro/earnings' });
  await emailUser(db, p.proId, (u) => emails.generic('payout_paid', u.email, `Payout of $${p.amount} sent`, 'Your payout was sent', [`Hi ${u.name},`, `We transferred $${p.amount} to your account ending ${p.ibanLast4 ?? '••••'}.`, ...(reference.trim() ? [`Reference: ${reference.trim()}`] : [])]));
  return updated;
}

export async function markPayoutFailed(db: Db, actor: Actor, id: string, reasonInput: string) {
  const reason = reasonInput.trim();
  if (!reason) throw new ServiceError('What went wrong? The therapist will see it.', { reason: 'Required' });
  const p = await requireProcessing(db, id);
  const updated = await auditedUpdate(db, actor, 'payouts', id, { status: 'failed', failureReason: reason }, 'payout.failed', 'amount');
  await notify(db, p.proId, { title: 'Payout failed', body: `$${p.amount}: ${reason}. Check your bank details in the app.`, type: 'system', link: '/pro/earnings' });
  return updated;
}

export type Payout = Doc<'payouts'>;
