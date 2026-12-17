// Therapist directory, bookings, sessions, reviews, refund requests, messages and reports.
import { z } from 'zod';
import type { StoredDoc } from '../../db/mapping';
import { repository } from '../../db/repository';
import { recomputeRating } from '../../services/accounts';
import { cancelAppointment, completeAppointment, rescheduleAppointment, slotLabel } from '../../services/appointments';
import { asServiceError, notify, todayKey } from '../../services/common';
import { createRefundRequest, paymentState, recordPayment, removePaymentRecord, PAYMENT_METHODS } from '../../services/money';
import { ApiError, actorOf, forbidden, notFound, parse, type ApiUser } from '../http';
import { api } from '../router';
import { BOOKABLE, contact, freeSlots, pageOf, paging, publicPro, requireBookablePro, toApi } from '../shape';

const users = (db: import('mongodb').Db) => db.collection<StoredDoc>('users');
const appts = (db: import('mongodb').Db) => db.collection<StoredDoc>('appointments');
const dateKey = z.iso.date('Pick a date');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── Directory ───────────────────────────────────────────────────────────────

// GET /pros?q=&specialty=&language=&mode=&type=&maxPrice=&limit=  Approved, active therapists only.
api.user('GET', '/pros', async ({ db, user, url }) => {
  const p = url.searchParams;
  const filter: Record<string, unknown> = { ...BOOKABLE };
  if (p.get('q')) filter.$or = [{ name: { $regex: esc(p.get('q')!), $options: 'i' } }, { specialties: { $regex: esc(p.get('q')!), $options: 'i' } }];
  if (p.get('specialty')) filter.specialties = p.get('specialty');
  if (p.get('language')) filter.languages = p.get('language');
  if (p.get('mode')) filter.sessionTypes = p.get('mode');
  if (p.get('type')) filter.proType = p.get('type');
  if (p.get('maxPrice')) filter.price = { $lte: Number(p.get('maxPrice')) };
  const network = await employerNetwork(db, user);
  if (p.get('covered') === '1') filter._id = { $in: network };
  const { limit } = paging(url);
  const rows = await users(db).find(filter as never).sort({ rating: -1, reviews: -1, _id: 1 }).limit(limit).toArray();
  return { items: rows.map((r) => ({ ...publicPro(r), coveredByEmployer: network.includes(r._id) })) };
}, ['client', 'org']);

api.user('GET', '/pros/:id', async ({ db, user, params }) => {
  const pro = await requireBookablePro(db, params.id);
  const [reviews, fav, network] = await Promise.all([
    db.collection<StoredDoc>('reviews').find({ proId: pro._id, hidden: { $ne: true } }).sort({ createdAt: -1 }).limit(10).toArray(),
    db.collection('favorites').countDocuments({ userId: user._id, proId: pro._id }),
    employerNetwork(db, user),
  ]);
  const names = await nameMap(db, reviews.filter((r) => !r.anonymous).map((r) => String(r.clientId)));
  return {
    pro: { ...publicPro(pro), coveredByEmployer: network.includes(pro._id) },
    reviews: reviews.map((r) => ({ id: r._id, rating: r.rating, text: r.text, reply: r.reply, createdAt: r.createdAt, by: r.anonymous ? 'Anonymous' : firstName(names[String(r.clientId)]) })),
    isFavorite: fav > 0,
  };
}, ['client', 'org']);

api.user('GET', '/pros/:id/slots', async ({ db, params, url }) => {
  const date = dateKey.safeParse(url.searchParams.get('date'));
  if (!date.success) throw new ApiError(400, 'Send ?date=YYYY-MM-DD', { date: 'Required' });
  const pro = await requireBookablePro(db, params.id);
  return { date: date.data, slots: await freeSlots(db, pro, date.data), modes: pro.sessionTypes };
}, ['client']);

api.user('GET', '/me/favorites', async ({ db, user }) => {
  const favs = await db.collection<StoredDoc>('favorites').find({ userId: user._id }).limit(100).toArray();
  const pros = await users(db).find({ _id: { $in: favs.map((f) => String(f.proId)) }, ...BOOKABLE } as never).toArray();
  return { items: pros.map(publicPro) };
}, ['client']);

api.user('PUT', '/me/favorites/:proId', async ({ db, user, params }) => {
  await requireBookablePro(db, params.proId);
  if (!(await db.collection('favorites').countDocuments({ userId: user._id, proId: params.proId }))) {
    await repository(db, 'favorites').create({ userId: user._id, proId: params.proId });
  }
  return { isFavorite: true };
}, ['client']);

api.user('DELETE', '/me/favorites/:proId', async ({ db, user, params }) => {
  await db.collection('favorites').deleteMany({ userId: user._id, proId: params.proId });
  return { isFavorite: false };
}, ['client']);

// ── Appointments ────────────────────────────────────────────────────────────

const side = (u: ApiUser) => (u.role === 'pro' ? 'proId' : 'clientId');

async function sessionView(db: import('mongodb').Db, a: StoredDoc, me: ApiUser) {
  const otherId = String(me.role === 'pro' ? a.clientId : a.proId);
  const other = await users(db).findOne({ _id: otherId });
  const pay = paymentState(a as never);
  return { ...toApi(a), with: contact(other), pay: { status: pay.status, due: pay.due, received: pay.received, outstanding: pay.outstanding, refunded: pay.refunded } };
}

// GET /me/appointments?when=upcoming|past  (a client's or a therapist's own sessions)
api.user('GET', '/me/appointments', async ({ db, user, url }) => {
  const past = url.searchParams.get('when') === 'past';
  const today = todayKey();
  const filter = past
    ? { [side(user)]: user._id, $or: [{ date: { $lt: today } }, { status: { $ne: 'booked' } }] }
    : { [side(user)]: user._id, status: 'booked', date: { $gte: today } };
  const { limit } = paging(url);
  const rows = await appts(db).find(filter as never).sort(past ? { date: -1, time: -1 } : { date: 1, time: 1 }).limit(limit).toArray();
  return { items: await Promise.all(rows.map((a) => sessionView(db, a, user))) };
}, ['client', 'pro']);

async function myAppointment(db: import('mongodb').Db, user: ApiUser, id: string) {
  const a = await appts(db).findOne({ _id: id });
  if (!a || a[side(user)] !== user._id) throw notFound('Session not found.');
  return a;
}

api.user('GET', '/appointments/:id', async ({ db, user, params }) => sessionView(db, await myAppointment(db, user, params.id), user), ['client', 'pro']);

// Employer coverage: the client's org pays when the therapist is in its network and sessions remain.
async function employerNetwork(db: import('mongodb').Db, user: ApiUser) {
  if (user.role !== 'client' || !user.orgId) return [] as string[];
  const org = await users(db).findOne({ _id: String(user.orgId), role: 'org' });
  return ((org?.proIds as string[] | undefined) ?? []);
}

async function coverage(db: import('mongodb').Db, user: ApiUser, proId: string) {
  if (!(await employerNetwork(db, user)).includes(proId)) return null;
  const org = (await users(db).findOne({ _id: String(user.orgId) }))!;
  const member = await db.collection<StoredDoc>('orgMembers').findOne({ orgId: org._id, userId: user._id, status: 'active' });
  if (!member) return null;
  // Claim one session atomically so two bookings can't both use the last one.
  const claimed = await db.collection('orgMembers').updateOne(
    { _id: member._id as never, sessionsUsed: { $lt: Number(org.sessionsPerMember) } }, { $inc: { sessionsUsed: 1 } },
  );
  return claimed.modifiedCount ? { orgId: org._id, memberId: member._id } : null;
}

// POST /appointments { proId, date, time, mode }  Payment is offline: the booking starts "not paid".
api.user('POST', '/appointments', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ proId: z.string().min(1), date: dateKey, time, mode: z.enum(['online', 'in-person']) }));
  const pro = await requireBookablePro(db, body.proId);
  if (!(pro.sessionTypes as string[]).includes(body.mode)) throw new ApiError(400, `${pro.name} doesn’t offer ${body.mode} sessions.`, { mode: 'Not offered' });
  if (!(await freeSlots(db, pro, body.date)).includes(body.time)) throw new ApiError(409, 'That time was just taken. Please pick another.', { time: 'Not available' });
  const covered = await coverage(db, user, pro._id);
  const price = Number(pro.price ?? 60);
  let appt;
  try {
    appt = await repository(db, 'appointments').create({
      proId: pro._id, clientId: user._id, date: body.date, time: body.time, mode: body.mode, status: 'booked', price, type: 'Individual Therapy',
      amountDue: covered ? 0 : price, amountReceived: 0, paymentStatus: covered ? 'paid' : 'unpaid',
      payment: covered ? { methodId: null, brand: null, last4: null, amount: 0, discount: 0, promo: null, coveredBy: covered.orgId } : null,
    });
  } catch (err) {
    if (covered) await db.collection('orgMembers').updateOne({ _id: covered.memberId as never }, { $inc: { sessionsUsed: -1 } });
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'That time was just taken. Please pick another.', { time: 'Not available' });
    throw asServiceError(err);
  }
  const when = slotLabel(appt);
  await notify(db, pro._id, { title: 'New booking', body: `${user.name} booked ${when} (${body.mode}).`, type: 'booking', link: `/pro/client/${user._id}` });
  await notify(db, user._id, { title: 'Session confirmed', body: `${pro.name} · ${when}${covered ? ' · covered by your employer' : ''}`, type: 'booking', link: '/client/therapy' });
  return Response.json(await sessionView(db, (await appts(db).findOne({ _id: appt.id }))!, user), { status: 201 });
}, ['client']);

api.user('POST', '/appointments/:id/cancel', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ reason: z.string().max(500).optional() }));
  const a = await myAppointment(db, user, params.id);
  const pro = user.role === 'pro' ? user : await users(db).findOne({ _id: String(a.proId) });
  const start = new Date(`${a.date}T${a.time}:00`);
  const late = start.getTime() - Date.now() < Number(pro?.cancellationHours ?? 24) * 3600_000;
  // Money already received is handled by a refund request (offline payments), not here.
  const r = await cancelAppointment(db, actorOf(user), a._id, { reason: body.reason ?? '', refund: 'none' }, { by: user.role as 'client' | 'pro' });
  return { ...(await sessionView(db, (await appts(db).findOne({ _id: a._id }))!, user)), lateCancellation: user.role === 'client' && late, coverageReturned: r.coverageReturned };
}, ['client', 'pro']);

api.user('POST', '/appointments/:id/reschedule', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ date: dateKey, time }));
  const a = await myAppointment(db, user, params.id);
  const pro = await users(db).findOne({ _id: String(a.proId) });
  // Clients pick from the therapist's free slots; a therapist may move their own session to any free time.
  if (user.role === 'client' && !(pro && (await freeSlots(db, pro, body.date)).includes(body.time))) {
    throw new ApiError(409, 'That time isn’t available.', { time: 'Not available' });
  }
  await rescheduleAppointment(db, actorOf(user), a._id, body, { by: user.role as 'client' | 'pro' });
  return sessionView(db, (await appts(db).findOne({ _id: a._id }))!, user);
}, ['client', 'pro']);

api.user('POST', '/appointments/:id/complete', async ({ db, user, params }) => {
  const a = await myAppointment(db, user, params.id);
  await completeAppointment(db, actorOf(user), a._id);
  return sessionView(db, (await appts(db).findOne({ _id: a._id }))!, user);
}, ['pro']);

// A therapist records money they received for their own session (cash, transfer …).
const paymentBody = z.strictObject({ amount: z.number().positive(), method: z.enum(PAYMENT_METHODS), receivedOn: z.iso.date().optional(), note: z.string().max(200).optional() });

api.user('POST', '/appointments/:id/payments', async ({ req, db, user, params }) => {
  const body = await parse(req, paymentBody);
  const a = await myAppointment(db, user, params.id);
  const rec = await recordPayment(db, actorOf(user), { kind: 'session', targetId: a._id, receivedBy: 'therapist', ...body }, { asTherapist: true });
  return Response.json(rec, { status: 201 });
}, ['pro']);

api.user('POST', '/orders/:id/payments', async ({ req, db, user, params }) => {
  const body = await parse(req, paymentBody);
  const rec = await recordPayment(db, actorOf(user), { kind: 'order', targetId: params.id, receivedBy: 'therapist', ...body }, { asTherapist: true });
  return Response.json(rec, { status: 201 });
}, ['pro']);

api.user('DELETE', '/payments/:id', async ({ db, user, params }) => {
  await removePaymentRecord(db, actorOf(user), params.id, { asTherapist: true });
  return { ok: true };
}, ['pro']);

// ── Reviews & refund requests ───────────────────────────────────────────────

api.user('POST', '/appointments/:id/review', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ rating: z.number().int().min(1).max(5), text: z.string().max(2000).default(''), anonymous: z.boolean().default(false) }));
  const a = await myAppointment(db, user, params.id);
  if (a.status !== 'completed') throw new ApiError(400, 'You can review a session once it has taken place.');
  if (a.reviewed || (await db.collection('reviews').countDocuments({ appointmentId: a._id }))) throw new ApiError(409, 'You already reviewed this session.');
  const review = await repository(db, 'reviews').create({ appointmentId: a._id, proId: a.proId, clientId: user._id, rating: body.rating, text: body.text.trim(), anonymous: body.anonymous });
  await appts(db).updateOne({ _id: a._id }, { $set: { reviewed: true } });
  await recomputeRating(db, String(a.proId));
  await notify(db, String(a.proId), { title: 'New review', body: `${body.rating}★ — ${body.text.trim().slice(0, 60) || 'No comment'}`, type: 'review', link: '/pro/reviews' });
  return Response.json(review, { status: 201 });
}, ['client']);

api.user('POST', '/refund-requests', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ kind: z.enum(['session', 'order']), targetId: z.string().min(1), reason: z.string().trim().min(1, 'Tell us why').max(1000) }));
  return Response.json(await createRefundRequest(db, user._id, body), { status: 201 });
}, ['client']);

api.user('GET', '/me/refund-requests', async ({ db, user, url }) => pageOf(db, 'refundRequests', { userId: user._id }, url), ['client']);

// Therapist: their reviews (hidden ones are flagged, not removed) and replies.
api.user('GET', '/pro/reviews', async ({ db, user, url }) => {
  const page = await pageOf(db, 'reviews', { proId: user._id }, url, (r) => ({
    id: r._id, rating: r.rating, text: r.text, reply: r.reply, replyAt: r.replyAt, createdAt: r.createdAt, hidden: !!r.hidden, anonymous: r.anonymous,
    clientId: r.anonymous ? undefined : r.clientId,
  }));
  return { ...page, rating: user.rating, reviews: user.reviews };
}, ['pro']);

api.user('PUT', '/pro/reviews/:id/reply', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ reply: z.string().trim().max(2000) }));
  const r = await db.collection<StoredDoc>('reviews').findOne({ _id: params.id, proId: user._id });
  if (!r) throw notFound();
  const patch = body.reply ? { reply: body.reply, replyAt: new Date().toISOString() } : { reply: undefined, replyAt: undefined };
  return repository(db, 'reviews').update(r._id, patch).catch(asServiceError);
}, ['pro']);

// ── Messages ────────────────────────────────────────────────────────────────
// Only people with a session together (booked or completed) can message each other.

export const threadKey = (a: string, b: string) => [a, b].sort().join('__');

async function canMessage(db: import('mongodb').Db, me: ApiUser, otherId: string) {
  const other = await users(db).findOne({ _id: otherId });
  if (!other || other.suspended || other._id === me._id) return null;
  const pair = me.role === 'pro' ? { proId: me._id, clientId: otherId } : { clientId: me._id, proId: otherId };
  const together = await appts(db).countDocuments({ ...pair, status: { $in: ['booked', 'completed'] } });
  return together ? other : null;
}

api.user('GET', '/me/threads', async ({ db, user }) => {
  const rows = await db.collection<StoredDoc>('messages').aggregate<{ _id: string; last: StoredDoc; unread: number }>([
    { $match: { $or: [{ fromId: user._id }, { toId: user._id }] } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$threadId', last: { $first: '$$ROOT' }, unread: { $sum: { $cond: [{ $and: [{ $eq: ['$toId', user._id] }, { $eq: ['$read', false] }] }, 1, 0] } } } },
    { $sort: { 'last.createdAt': -1 } },
    { $limit: 50 },
  ]).toArray();
  const ids = rows.map((r) => (r.last.fromId === user._id ? String(r.last.toId) : String(r.last.fromId)));
  const people = await users(db).find({ _id: { $in: ids } }).toArray();
  const byId = Object.fromEntries(people.map((p) => [p._id, p]));
  return { items: rows.map((r, i) => ({ with: contact(byId[ids[i]] ?? null), last: { text: r.last.text, fromMe: r.last.fromId === user._id, createdAt: r.last.createdAt }, unread: r.unread })) };
}, ['client', 'pro']);

api.user('GET', '/messages/:userId', async ({ db, user, params, url }) => {
  const other = await users(db).findOne({ _id: params.userId });
  if (!other) throw notFound();
  const page = await pageOf(db, 'messages', { threadId: threadKey(user._id, other._id) }, url);
  return { with: contact(other), canReply: !!(await canMessage(db, user, other._id)), ...page };
}, ['client', 'pro']);

api.user('POST', '/messages/:userId', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ text: z.string().trim().min(1, 'Write a message').max(4000) }));
  const other = await canMessage(db, user, params.userId);
  if (!other) throw forbidden('You can message a therapist once you have a session booked with them.');
  const msg = await repository(db, 'messages').create({ threadId: threadKey(user._id, other._id), fromId: user._id, toId: other._id, text: body.text, read: false });
  await notify(db, other._id, { title: `Message from ${user.name}`, body: body.text.slice(0, 80), type: 'message', link: `/messages/${user._id}` });
  return Response.json(msg, { status: 201 });
}, ['client', 'pro']);

api.user('POST', '/messages/:userId/read', async ({ db, user, params }) => {
  const r = await db.collection('messages').updateMany({ fromId: params.userId, toId: user._id, read: false }, { $set: { read: true } });
  return { updated: r.modifiedCount };
}, ['client', 'pro']);

// ── Reports ─────────────────────────────────────────────────────────────────

api.user('POST', '/reports', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ type: z.enum(['review', 'user', 'message', 'product']), targetId: z.string().min(1), reason: z.string().trim().min(1, 'Tell us what’s wrong').max(1000) }));
  // You can only report what you can see: a message you received, a review of you, a listed product, a person you had contact with.
  const col = { review: 'reviews', user: 'users', message: 'messages', product: 'products' }[body.type];
  const target = await db.collection<StoredDoc>(col).findOne({ _id: body.targetId });
  if (!target) throw notFound();
  if (body.type === 'message' && target.toId !== user._id) throw forbidden();
  if (body.type === 'user' && !(await canMessage(db, user, body.targetId))) throw forbidden();
  if (await db.collection('reports').countDocuments({ reporterId: user._id, targetId: body.targetId, status: 'open' })) {
    throw new ApiError(409, 'You already reported this. We’re looking into it.');
  }
  const report = await repository(db, 'reports').create({ ...body, reporterId: user._id, status: 'open' });
  return Response.json({ id: report.id, status: report.status }, { status: 201 });
});

// ── helpers ─────────────────────────────────────────────────────────────────

const firstName = (n: unknown) => String(n ?? 'Client').split(' ')[0];
async function nameMap(db: import('mongodb').Db, ids: string[]) {
  const rows = await users(db).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, r.name]));
}
