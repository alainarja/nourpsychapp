// Refunds, refund requests, therapist earnings and payouts. No payment provider is connected yet:
// a refund or payout here records the decision, and the money is moved by hand (bank / card portal).
import type { Db } from 'mongodb';
import { repository } from '../db/repository';
import { emails } from '../email/templates';
import type { Doc } from '../schemas';
import { auditedCreate, auditedUpdate, getUser, notify, ServiceError, type Actor } from './common';
import { getSettings } from './content';
import { effectiveRate } from './commission';
import { emailUser } from './mail';

const round = (n: number) => Math.round(n * 100) / 100;
type Kind = 'session' | 'order';

// ── What can still be refunded ──────────────────────────────────────────────

async function loadTarget(db: Db, kind: Kind, id: string) {
  if (kind === 'session') {
    const a = await repository(db, 'appointments').get(id);
    if (!a) throw new ServiceError('This session no longer exists.');
    const paid = a.paymentStatus === 'unpaid' ? 0 : a.payment ? a.payment.amount : a.price;
    return { kind, id, userId: a.clientId, paid, refunded: a.refunded ?? 0, label: `Session on ${a.date}` };
  }
  const o = await repository(db, 'orders').get(id);
  if (!o) throw new ServiceError('This order no longer exists.');
  const product = await repository(db, 'products').get(o.productId);
  const paid = typeof o.payment?.amount === 'number' ? o.payment.amount : o.price;
  return { kind, id, userId: o.buyerId, paid, refunded: o.refunded ?? 0, label: product ? `“${product.title}”` : 'Marketplace order' };
}

export async function refundable(db: Db, kind: Kind, id: string) {
  const t = await loadTarget(db, kind, id);
  return { ...t, available: round(Math.max(0, t.paid - t.refunded)) };
}

// ── Refunds ─────────────────────────────────────────────────────────────────

export async function refundPayment(
  db: Db, actor: Actor,
  input: { kind: Kind; targetId: string; amount: number; reason: string; requestId?: string },
  { silent = false } = {},
) {
  const reason = input.reason.trim();
  const errors: Record<string, string> = {};
  if (!reason) errors.reason = 'Required';
  if (!(input.amount > 0)) errors.amount = 'Must be more than 0';
  const t = await refundable(db, input.kind, input.targetId);
  if (input.amount > t.available) errors.amount = t.available ? `At most $${t.available}` : 'Nothing left to refund';
  if (Object.keys(errors).length) throw new ServiceError(errors.amount && t.available === 0 ? 'This payment has nothing left to refund.' : 'Please fix the highlighted fields.', errors);

  const amount = round(input.amount);
  const refund = await auditedCreate(db, actor, 'refunds', {
    kind: input.kind, targetId: input.targetId, userId: t.userId, amount, reason, requestId: input.requestId, createdBy: actor.id,
  }, 'refund.issued', 'reason');
  const total = round(t.refunded + amount);
  const full = total >= t.paid;
  if (input.kind === 'session') {
    await auditedUpdate(db, actor, 'appointments', input.targetId, { refunded: total, paymentStatus: full ? 'refunded' : 'partially_refunded' }, undefined, 'date');
  } else {
    await auditedUpdate(db, actor, 'orders', input.targetId, { refunded: total, status: full ? 'refunded' : 'partially_refunded' }, undefined, 'id');
  }
  if (!silent) {
    await notify(db, t.userId, { title: 'Refund issued', body: `$${amount} for ${t.label}. It can take a few days to reach your account.`, type: 'order', link: null });
  }
  await emailUser(db, t.userId, (u) => emails.generic('refund_issued', u.email, `Refund of $${amount}`, 'Your refund is on its way', [
    `Hi ${u.name},`, `We’ve refunded $${amount} for ${t.label}.`, `Reason: ${reason}`, 'Depending on your bank, it can take 5–10 working days to appear.',
  ]));
  return refund;
}

// ── Refund requests ─────────────────────────────────────────────────────────

// From the app (Phase 5): the client asks; one open request per payment.
export async function createRefundRequest(db: Db, userId: string, input: { kind: Kind; targetId: string; reason: string }) {
  const t = await refundable(db, input.kind, input.targetId);
  if (t.userId !== userId) throw new ServiceError('Not your payment.');
  if (t.available <= 0) throw new ServiceError('There is nothing left to refund on this payment.');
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

export type Earnings = {
  sessions: { count: number; gross: number; commission: number; net: number; rate: number | null };
  marketplace: { count: number; gross: number; commission: number; net: number; rate: number | null };
  earned: number; paidOut: number; processing: number; balance: number;
};

// Completed sessions and marketplace sales, after refunds and commission, minus payouts.
export async function therapistEarnings(db: Db, proId: string): Promise<Earnings> {
  const [settings, pro, sessions, orders, payouts] = await Promise.all([
    getSettings(db, 'platform'),
    getUser(db, proId),
    db.collection('appointments').find({ proId, status: 'completed' }, { projection: { price: 1, refunded: 1, payment: 1 } }).toArray(),
    db.collection('orders').find({ sellerId: proId }, { projection: { price: 1, refunded: 1 } }).toArray(),
    db.collection('payouts').find({ proId }, { projection: { amount: 1, status: 1 } }).toArray(),
  ]);
  const part = (rows: Record<string, unknown>[], kind: 'session' | 'marketplace') => {
    const { rate } = effectiveRate(settings, pro as never, kind);
    // The therapist earns the listed price; refunds come out of it.
    const gross = round(rows.reduce((s, r) => s + Math.max(0, Number(r.price) - Number(r.refunded ?? 0)), 0));
    const commission = round(gross * (rate ?? 0));
    return { count: rows.length, gross, commission, net: round(gross - commission), rate };
  };
  const s = part(sessions, 'session');
  const m = part(orders, 'marketplace');
  const sum = (status: string) => round(payouts.filter((p) => p.status === status).reduce((t, p) => t + Number(p.amount), 0));
  const earned = round(s.net + m.net);
  const paidOut = sum('paid');
  const processing = sum('processing');
  return { sessions: s, marketplace: m, earned, paidOut, processing, balance: round(earned - paidOut - processing) };
}

export async function createPayout(db: Db, actor: Actor, proId: string, amountInput: number) {
  const pro = await getUser(db, proId);
  if (!pro || pro.role !== 'pro') throw new ServiceError('Therapist not found.');
  if (!pro.payoutMethod) throw new ServiceError('This therapist has no bank account on file yet.');
  const { balance } = await therapistEarnings(db, proId);
  const amount = round(amountInput);
  if (!(amount > 0)) throw new ServiceError('Enter an amount.', { amount: 'Must be more than 0' });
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
