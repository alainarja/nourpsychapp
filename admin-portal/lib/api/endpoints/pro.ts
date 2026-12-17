// Therapist area. A therapist sees a client's records only if the client has (or had) a session with them.
// Medications and prescriptions are for psychiatrists only.
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { StoredDoc } from '../../db/mapping';
import { repository } from '../../db/repository';
import { auditedUpdate, asServiceError, notify, todayKey } from '../../services/common';
import { therapistEarnings } from '../../services/money';
import { ApiError, actorOf, forbidden, notFound, parse, type ApiUser } from '../http';
import { api } from '../router';
import { contact, pageOf, toApi } from '../shape';
import { scoreAssessment } from './wellbeing';

const users = (db: Db) => db.collection<StoredDoc>('users');
const appts = (db: Db) => db.collection<StoredDoc>('appointments');

async function myClient(db: Db, pro: ApiUser, clientId: string) {
  const linked = await appts(db).countDocuments({ proId: pro._id, clientId, status: { $in: ['booked', 'completed'] } });
  const client = linked ? await users(db).findOne({ _id: clientId, role: 'client' }) : null;
  if (!client) throw notFound('Client not found.');
  return client;
}

function requirePsychiatrist(pro: ApiUser) {
  if (pro.proType !== 'psychiatrist') throw forbidden('Only psychiatrists can manage medications and prescriptions.');
}

// ── Dashboard, calendar, clients ──

api.user('GET', '/pro/dashboard', async ({ db, user }) => {
  const today = todayKey();
  const [todays, upcoming, unread, openProducts] = await Promise.all([
    appts(db).find({ proId: user._id, date: today, status: { $ne: 'cancelled' } }).sort({ time: 1 }).toArray(),
    appts(db).countDocuments({ proId: user._id, status: 'booked', date: { $gte: today } }),
    db.collection('messages').countDocuments({ toId: user._id, read: false }),
    db.collection('products').countDocuments({ sellerId: user._id, reviewStatus: { $ne: 'approved' } }),
  ]);
  const names = await users(db).find({ _id: { $in: todays.map((a) => String(a.clientId)) } }, { projection: { name: 1 } }).toArray();
  const name = Object.fromEntries(names.map((n) => [n._id, n.name]));
  return {
    approval: { verified: !!user.verified, status: user.verificationStatus, note: user.verificationNote ?? null },
    today: todays.map((a) => ({ id: a._id, time: a.time, mode: a.mode, status: a.status, client: { id: a.clientId, name: name[String(a.clientId)] ?? 'Deleted account' } })),
    upcomingSessions: upcoming, unreadMessages: unread, productsInReview: openProducts, rating: user.rating, reviews: user.reviews,
  };
}, ['pro']);

// GET /pro/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD (at most 62 days)
api.user('GET', '/pro/calendar', async ({ db, user, url }) => {
  const from = url.searchParams.get('from') ?? todayKey();
  const to = url.searchParams.get('to') ?? from;
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (!(days >= 0 && days <= 62)) throw new ApiError(400, 'Use a range of up to 62 days.');
  const rows = await appts(db).find({ proId: user._id, date: { $gte: from, $lte: to } }).sort({ date: 1, time: 1 }).limit(500).toArray();
  const names = await users(db).find({ _id: { $in: [...new Set(rows.map((a) => String(a.clientId)))] } }, { projection: { name: 1 } }).toArray();
  const name = Object.fromEntries(names.map((n) => [n._id, n.name]));
  return { items: rows.map((a) => ({ ...toApi(a), client: { id: a.clientId, name: name[String(a.clientId)] ?? 'Deleted account' } })), blockedDates: user.blockedDates ?? [], availability: user.availability };
}, ['pro']);

api.user('GET', '/pro/clients', async ({ db, user }) => {
  const today = todayKey();
  const rows = await appts(db).aggregate<{ _id: string; sessions: number; last: string | null; next: string | null }>([
    { $match: { proId: user._id, status: { $in: ['booked', 'completed'] } } },
    { $group: {
      _id: '$clientId', sessions: { $sum: 1 },
      last: { $max: { $cond: [{ $lt: ['$date', today] }, '$date', null] } },
      next: { $min: { $cond: [{ $and: [{ $gte: ['$date', today] }, { $eq: ['$status', 'booked'] }] }, '$date', null] } },
    } },
    { $limit: 500 },
  ]).toArray();
  const people = await users(db).find({ _id: { $in: rows.map((r) => r._id) } }, { projection: { name: 1, concern: 1 } }).toArray();
  const byId = Object.fromEntries(people.map((p) => [p._id, p]));
  return {
    items: rows.filter((r) => byId[r._id]).map((r) => ({ id: r._id, name: byId[r._id].name, concern: byId[r._id].concern, sessions: r.sessions, lastSession: r.last, nextSession: r.next }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  };
}, ['pro']);

// Everything about one client that this therapist may see. Other therapists' notes are never included.
api.user('GET', '/pro/clients/:id', async ({ db, user, params }) => {
  const client = await myClient(db, user, params.id);
  const mine = { proId: user._id, clientId: client._id };
  const [sessions, notes, meds, rx, profile, assessments] = await Promise.all([
    appts(db).find(mine).sort({ date: -1, time: -1 }).limit(50).toArray(),
    db.collection<StoredDoc>('notes').find(mine).sort({ createdAt: -1 }).limit(50).toArray(),
    db.collection<StoredDoc>('medications').find({ clientId: client._id }).sort({ createdAt: -1 }).limit(50).toArray(),
    db.collection<StoredDoc>('prescriptions').find(mine).sort({ createdAt: -1 }).limit(50).toArray(),
    db.collection<StoredDoc>('clinicalProfiles').findOne(mine),
    db.collection<StoredDoc>('assessments').find({ userId: client._id }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);
  return {
    client: { ...contact(client), concern: client.concern, approach: client.approach },
    sessions: sessions.map(toApi), notes: notes.map(toApi), medications: user.proType === 'psychiatrist' ? meds.map(toApi) : [],
    prescriptions: rx.map(toApi), clinicalProfile: toApi(profile), assessments: assessments.map(toApi),
  };
}, ['pro']);

// ── Session notes ──
const noteBody = z.strictObject({ text: z.string().trim().min(1, 'Write something').max(20_000), template: z.string().max(60).nullable().optional() });

api.user('POST', '/pro/clients/:id/notes', async ({ req, db, user, params }) => {
  const body = await parse(req, noteBody);
  const client = await myClient(db, user, params.id);
  return Response.json(await repository(db, 'notes').create({ proId: user._id, clientId: client._id, ...body }), { status: 201 });
}, ['pro']);

async function mine(db: Db, col: string, id: string, proId: string) {
  const doc = await db.collection<StoredDoc>(col).findOne({ _id: id, proId });
  if (!doc) throw notFound();
  return doc;
}

api.user('PATCH', '/pro/notes/:id', async ({ req, db, user, params }) => {
  const body = await parse(req, noteBody.partial());
  await mine(db, 'notes', params.id, user._id);
  return repository(db, 'notes').update(params.id, body).catch(asServiceError);
}, ['pro']);

api.user('DELETE', '/pro/notes/:id', async ({ db, user, params }) => {
  await mine(db, 'notes', params.id, user._id);
  await repository(db, 'notes').remove(params.id);
  return { ok: true };
}, ['pro']);

// ── Clinical profile, assessments ──
api.user('PUT', '/pro/clients/:id/clinical-profile', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ allergies: z.string().max(2000), conditions: z.string().max(2000) }));
  const client = await myClient(db, user, params.id);
  const existing = await db.collection<StoredDoc>('clinicalProfiles').findOne({ proId: user._id, clientId: client._id });
  return existing
    ? repository(db, 'clinicalProfiles').update(existing._id, body)
    : repository(db, 'clinicalProfiles').create({ proId: user._id, clientId: client._id, ...body });
}, ['pro']);

api.user('POST', '/pro/clients/:id/assessments', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ type: z.string().min(1), answers: z.array(z.number().int().min(0)).max(100) }));
  const client = await myClient(db, user, params.id);
  const result = await scoreAssessment(db, body.type, body.answers);
  return Response.json(await repository(db, 'assessments').create({ userId: client._id, administeredBy: user._id, type: body.type, answers: body.answers, ...result }), { status: 201 });
}, ['pro']);

// ── Medications & prescriptions (psychiatrists) ──
const medBody = z.strictObject({
  name: z.string().trim().min(1).max(120), dose: z.string().trim().min(1).max(60), frequency: z.string().trim().min(1).max(60),
  startDate: z.iso.date().optional(), endDate: z.iso.date().optional(), instructions: z.string().max(1000).optional(),
});

api.user('POST', '/pro/clients/:id/medications', async ({ req, db, user, params }) => {
  requirePsychiatrist(user);
  const body = await parse(req, medBody);
  const client = await myClient(db, user, params.id);
  const med = await repository(db, 'medications').create({ clientId: client._id, proId: user._id, ...body, status: 'active' }).catch(asServiceError);
  await notify(db, client._id, { title: 'New medication plan', body: `${user.name} added ${body.name} (${body.dose}).`, type: 'reminder', link: '/client/medications' });
  return Response.json(med, { status: 201 });
}, ['pro']);

api.user('PATCH', '/pro/medications/:id', async ({ req, db, user, params }) => {
  requirePsychiatrist(user);
  const body = await parse(req, medBody.partial().extend({ status: z.enum(['active', 'stopped']).optional() }));
  await mine(db, 'medications', params.id, user._id);
  return repository(db, 'medications').update(params.id, body).catch(asServiceError);
}, ['pro']);

api.user('POST', '/pro/clients/:id/prescriptions', async ({ req, db, user, params }) => {
  requirePsychiatrist(user);
  const body = await parse(req, z.strictObject({
    medication: z.string().trim().min(1).max(120), dose: z.string().trim().min(1).max(60), quantity: z.number().int().positive().max(1000),
    refills: z.number().int().min(0).max(12), pharmacy: z.string().trim().max(200).default(''),
  }));
  const client = await myClient(db, user, params.id);
  return Response.json(await repository(db, 'prescriptions').create({ clientId: client._id, proId: user._id, ...body, status: 'draft' }), { status: 201 });
}, ['pro']);

api.user('POST', '/pro/prescriptions/:id/send', async ({ db, user, params }) => {
  requirePsychiatrist(user);
  const rx = await mine(db, 'prescriptions', params.id, user._id);
  if (rx.status === 'sent') throw new ApiError(409, 'Already sent.');
  if (!String(rx.pharmacy).trim()) throw new ApiError(400, 'Add a pharmacy first.', { pharmacy: 'Required' });
  const updated = await repository(db, 'prescriptions').update(rx._id, { status: 'sent', sentAt: new Date().toISOString() });
  await notify(db, String(rx.clientId), { title: 'Prescription sent', body: `${rx.medication} was sent to ${rx.pharmacy}.`, type: 'reminder', link: '/client/medications' });
  return updated;
}, ['pro']);

// ── Approval, earnings ──

// Submits license documents for review (file upload itself arrives with file storage, Phase 7).
api.user('POST', '/pro/verification', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({
    license: z.string().trim().min(1, 'Required').max(80),
    documents: z.array(z.strictObject({ type: z.string().min(1).max(60), name: z.string().min(1).max(200) })).min(1, 'Add at least one document').max(10),
  }));
  if (user.verificationStatus === 'approved') throw new ApiError(409, 'Your account is already approved.');
  const now = new Date().toISOString();
  await auditedUpdate(db, actorOf(user), 'users', user._id, {
    license: body.license, verificationDocs: body.documents.map((d) => ({ ...d, uploadedAt: now })),
    verificationStatus: 'pending', verificationSubmittedAt: now, verificationNote: null,
  }, 'therapist.submitted');
  return { verificationStatus: 'pending' };
}, ['pro']);

api.user('GET', '/pro/earnings', async ({ db, user, url }) => {
  const [earnings, payouts] = await Promise.all([therapistEarnings(db, user._id), pageOf(db, 'payouts', { proId: user._id }, url, (p) => ({ ...toApi(p), createdBy: undefined }))]);
  return { earnings, payouts };
}, ['pro']);
