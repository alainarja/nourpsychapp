import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ensureIndexes } from '../lib/db/indexes';
import { repository } from '../lib/db/repository';
import { seedDatabase } from '../lib/db/seed';
import { cancelAppointment, completeAppointment, refundableAmount, rescheduleAppointment } from '../lib/services/appointments';
import { audienceUsers, sendBroadcast } from '../lib/services/broadcasts';
import { updateSettings } from '../lib/services/content';
import { closeReport, editReviewReply, REMOVED, setReviewHidden } from '../lib/services/moderation';
import {
  approveRefundRequest, createPayout, recordPayment, removePaymentRecord, createRefundRequest, declineRefundRequest, markPayoutFailed, markPayoutPaid, refundPayment, therapistEarnings,
} from '../lib/services/money';
import { todayKey } from '../lib/services/common';

let server: MongoMemoryServer;
let client: MongoClient;
let db: Db;
const admin = { id: 'admin_1', name: 'Platform Admin' };
const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return todayKey(d);
};
const notes = (userId: string) => db.collection('notifications').find({ userId }).toArray();
// Seed notifications can be dated later today, so look for the title rather than the newest.
const titles = async (userId: string) => (await notes(userId)).map((n) => n.title);

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  db = client.db('ops-test');
  await ensureIndexes(db);
});
beforeEach(async () => {
  await seedDatabase(db);
});
afterAll(async () => {
  await client?.close();
  await server?.stop();
});

async function upcoming() {
  const a = await db.collection('appointments').findOne({ status: 'booked', date: { $gte: todayKey() } });
  return repository(db, 'appointments').get(String(a!._id));
}

describe('appointments', () => {
  it('cancels with a reason, refunds in full and tells both people once', async () => {
    const a = (await upcoming())!;
    await expect(cancelAppointment(db, admin, a.id, { reason: ' ', refund: 'full' })).rejects.toThrow(/reason/);
    await recordPayment(db, admin, { kind: 'session', targetId: a.id, amount: a.price, method: 'cash', receivedBy: 'platform' });
    const before = (await notes(a.clientId)).length;
    const { refunded } = await cancelAppointment(db, admin, a.id, { reason: 'Therapist unwell', refund: 'full' });
    expect(refunded).toBe(a.price);
    expect(await repository(db, 'appointments').get(a.id)).toMatchObject({ status: 'cancelled', cancelledBy: 'admin', paymentStatus: 'paid', refunded: a.price });
    expect((await notes(a.clientId)).length).toBe(before + 1);
    await expect(cancelAppointment(db, admin, a.id, { reason: 'x', refund: 'none' })).rejects.toThrow(/already cancelled/);
  });

  it('gives an employer-covered session back to the member', async () => {
    const a = (await upcoming())!;
    await db.collection('orgMembers').updateOne({}, { $set: { userId: a.clientId, sessionsUsed: 2 } });
    const member = await db.collection('orgMembers').findOne({ userId: a.clientId });
    await repository(db, 'appointments').update(a.id, { payment: { methodId: null, brand: null, last4: null, amount: 0, discount: 0, promo: null, coveredBy: member!.orgId } });
    const { coverageReturned, refunded } = await cancelAppointment(db, admin, a.id, { reason: 'Clash', refund: 'full' });
    expect([coverageReturned, refunded]).toEqual([true, 0]);
    expect((await db.collection('orgMembers').findOne({ _id: member!._id }))!.sessionsUsed).toBe(1);
  });

  it('reschedules without touching the payment and refuses a taken slot', async () => {
    const a = (await upcoming())!;
    const other = await db.collection('appointments').findOne({ proId: a.proId, status: 'booked', _id: { $ne: a.id as never } });
    if (other) await expect(rescheduleAppointment(db, admin, a.id, { date: other.date, time: other.time })).rejects.toThrow(/already has a session/);
    await expect(rescheduleAppointment(db, admin, a.id, { date: addDays(-1), time: '10:00' })).rejects.toThrow(/fix/);
    const moved = await rescheduleAppointment(db, admin, a.id, { date: addDays(40), time: '07:30' });
    expect(moved).toMatchObject({ date: addDays(40), time: '07:30', rescheduledFrom: { date: a.date, time: a.time }, price: a.price });
    expect(await titles(a.clientId)).toContain('Session rescheduled');
  });

  it('only completes sessions that have happened', async () => {
    const future = await db.collection('appointments').findOne({ status: 'booked', date: { $gt: todayKey() } });
    await expect(completeAppointment(db, admin, String(future!._id))).rejects.toThrow(/hasn’t happened/);
  });
});

describe('refunds', () => {
  it('refunds in parts up to what was paid', async () => {
    const a = (await repository(db, 'appointments').get('appt_pro_nour_client_sara_-17_10:00'))!;
    await refundPayment(db, admin, { kind: 'session', targetId: a.id, amount: 20, reason: 'Late start' });
    expect(await repository(db, 'appointments').get(a.id)).toMatchObject({ paymentStatus: 'paid', refunded: 20 });
    const err = await refundPayment(db, admin, { kind: 'session', targetId: a.id, amount: a.price, reason: 'x' }).catch((e) => e);
    expect(err.fields.amount).toBe(`At most $${a.price - 20}`);
    expect(refundableAmount((await repository(db, 'appointments').get(a.id))!)).toBe(a.price - 20);
  });

  it('handles a refund request from start to finish', async () => {
    await approveRefundRequest(db, admin, 'rr_2', { amount: 25, note: 'Duplicate purchase' });
    expect(await repository(db, 'refundRequests').get('rr_2')).toMatchObject({ status: 'approved', decidedBy: 'admin_1' });
    expect(await repository(db, 'orders').get('ord_1')).toMatchObject({ paymentStatus: 'paid', refunded: 25 });
    await expect(approveRefundRequest(db, admin, 'rr_2', { amount: 1 })).rejects.toThrow(/Already approved/);
    // Nothing left: the client can't ask again.
    await expect(createRefundRequest(db, 'client_sara', { kind: 'order', targetId: 'ord_1', reason: 'again' })).rejects.toThrow(/nothing to refund/);

    await expect(declineRefundRequest(db, admin, 'rr_1', '')).rejects.toThrow(/Explain/);
    await declineRefundRequest(db, admin, 'rr_1', 'The session ran its full length after reconnecting.');
    expect(await titles('client_omar')).toContain('Refund request declined');
    expect(await db.collection('emailLog').countDocuments({ tag: { $in: ['refund_issued', 'refund_declined'] } })).toBeGreaterThanOrEqual(2);
  });

  it('allows one open request per payment, from the payment’s owner', async () => {
    await expect(createRefundRequest(db, 'client_hadi', { kind: 'session', targetId: 'appt_pro_nour_client_sara_-3_10:00', reason: 'x' })).rejects.toThrow(/Not your payment/);
    await createRefundRequest(db, 'client_sara', { kind: 'session', targetId: 'appt_pro_nour_client_sara_-3_10:00', reason: 'Bad connection' });
    await expect(createRefundRequest(db, 'client_sara', { kind: 'session', targetId: 'appt_pro_nour_client_sara_-3_10:00', reason: 'again' })).rejects.toThrow(/already asked/);
  });
});

describe('offline payments', () => {
  it('moves from not paid to partially paid to paid, and can be corrected', async () => {
    const a = (await upcoming())!;
    expect(a.paymentStatus).toBe('unpaid');
    const first = await recordPayment(db, admin, { kind: 'session', targetId: a.id, amount: 20, method: 'cash', receivedBy: 'platform' });
    expect(await repository(db, 'appointments').get(a.id)).toMatchObject({ paymentStatus: 'partially_paid', amountReceived: 20 });
    const err = await recordPayment(db, admin, { kind: 'session', targetId: a.id, amount: a.price, method: 'cash', receivedBy: 'platform' }).catch((e) => e);
    expect(err.fields.amount).toBe(`Only $${a.price - 20} is still due`);
    await recordPayment(db, admin, { kind: 'session', targetId: a.id, amount: a.price - 20, method: 'bank_transfer', receivedBy: 'platform' });
    expect((await repository(db, 'appointments').get(a.id))!.paymentStatus).toBe('paid');
    await removePaymentRecord(db, admin, first.id);
    expect(await repository(db, 'appointments').get(a.id)).toMatchObject({ paymentStatus: 'partially_paid', amountReceived: a.price - 20 });
  });

  it('lets a therapist record only their own sessions, as money they received', async () => {
    const a = (await upcoming())!;
    const other = a.proId === 'pro_sarah' ? 'pro_nour' : 'pro_sarah';
    await expect(recordPayment(db, { id: other, name: 'X' }, { kind: 'session', targetId: a.id, amount: 10, method: 'cash', receivedBy: 'platform' }, { asTherapist: true })).rejects.toThrow(/Not your/);
    const r = await recordPayment(db, { id: a.proId, name: 'Pro' }, { kind: 'session', targetId: a.id, amount: 10, method: 'cash', receivedBy: 'platform' }, { asTherapist: true });
    expect(r.receivedBy).toBe('therapist');
  });

  it('counts commission the therapist owes when they collected the money', async () => {
    await updateSettings(db, admin, 'platform', { sessionCommissionRate: 0.2 });
    const before = await therapistEarnings(db, 'pro_karim');
    const a = await db.collection('appointments').findOne({ proId: 'pro_karim', status: 'booked' });
    const id = String(a!._id);
    await db.collection('appointments').updateOne({ _id: id as never }, { $set: { status: 'completed', date: '2020-01-01' } });
    await recordPayment(db, { id: 'pro_karim', name: 'Karim' }, { kind: 'session', targetId: id, amount: a!.price, method: 'cash', receivedBy: 'therapist' }, { asTherapist: true });
    const after = await therapistEarnings(db, 'pro_karim');
    // They keep the price but owe 20% of it to the platform.
    expect(after.balance).toBeCloseTo(before.balance - a!.price * 0.2);
  });
});

describe('payouts', () => {
  it('pays out up to the balance after commission and refunds', async () => {
    await updateSettings(db, admin, 'platform', { sessionCommissionRate: 0.2, marketplaceCommissionRate: 0.1 });
    const e = await therapistEarnings(db, 'pro_nour');
    expect(e.sessions.net).toBeCloseTo(e.sessions.collected * 0.8);
    expect(e.balance).toBeCloseTo(e.earned - e.paidOut - e.processing);
    await db.collection('users').updateOne({ _id: 'pro_nour' as never }, { $set: { payoutMethod: { holder: 'Nour', bank: 'Bank', ibanLast4: '1234', country: 'LB' } } });
    await expect(createPayout(db, admin, 'pro_nour', e.balance + 1)).rejects.toThrow(/balance/);
    const amount = Math.floor(e.balance / 2);
    expect(amount).toBeGreaterThan(0);
    const p = await createPayout(db, admin, 'pro_nour', amount);
    expect((await therapistEarnings(db, 'pro_nour')).balance).toBeCloseTo(e.balance - amount);
    await markPayoutPaid(db, admin, p.id, 'TRX-1');
    await expect(markPayoutFailed(db, admin, p.id, 'x')).rejects.toThrow(/already paid/);
  });
});

describe('moderation', () => {
  it('hides a review and recomputes the rating; edits or removes a reply', async () => {
    const r = (await repository(db, 'reviews').get('rev_3'))!;
    await expect(setReviewHidden(db, admin, r.id, true)).rejects.toThrow(/why/);
    await setReviewHidden(db, admin, r.id, true, 'Identifying details');
    const visible = await db.collection('reviews').find({ proId: r.proId, hidden: { $ne: true } }).toArray();
    expect(((await repository(db, 'users').get(r.proId)) as { reviews: number }).reviews).toBe(visible.length);
    await editReviewReply(db, admin, r.id, 'Thank you!');
    expect((await repository(db, 'reviews').get(r.id))!.reply).toBe('Thank you!');
    await editReviewReply(db, admin, r.id, '');
    expect((await repository(db, 'reviews').get(r.id))!.reply).toBeUndefined();
  });

  it('resolves a report with an action, and dismisses another', async () => {
    await closeReport(db, admin, 'rep_1', { outcome: 'resolved', note: 'Removed identifying details', action: 'review_hidden' });
    expect((await repository(db, 'reviews').get('rev_3'))!.hidden).toBe(true);
    expect(await repository(db, 'reports').get('rep_1')).toMatchObject({ status: 'resolved', actionTaken: 'review_hidden', resolvedBy: 'admin_1' });
    await expect(closeReport(db, admin, 'rep_2', { outcome: 'resolved', note: 'x', action: 'review_hidden' })).rejects.toThrow(/doesn’t apply/);
    await closeReport(db, admin, 'rep_2', { outcome: 'resolved', note: 'Off-platform contact', action: 'message_removed' });
    expect((await repository(db, 'messages').get('msg_2'))!.text).toBe(REMOVED);
    expect(await titles('client_bella')).toContain('Thanks for your report');
  });
});

describe('broadcasts', () => {
  it('sends to a role, skipping suspended accounts, with the name filled in', async () => {
    await db.collection('users').updateOne({ role: 'client' }, { $set: { suspended: true } });
    const clients = await db.collection('users').countDocuments({ role: 'client', suspended: { $ne: true } });
    expect((await audienceUsers(db, 'client')).length).toBe(clients);
    await expect(sendBroadcast(db, admin, { audience: 'client', title: '', body: 'b', email: false })).rejects.toThrow(/fix/);
    const { recipients } = await sendBroadcast(db, admin, { audience: 'client', title: 'Hello {{name}}', body: 'News', link: '/client', email: true });
    expect(recipients).toBe(clients);
    expect(await titles('client_sara')).toContain('Hello Sara');
    expect(await db.collection('broadcasts').countDocuments()).toBe(1);
  });
});
