// A client's own wellbeing data: moods, goals, journey summary, self-assessments, Mirror chat, medications.
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { StoredDoc } from '../../db/mapping';
import { repository } from '../../db/repository';
import { asServiceError, todayKey } from '../../services/common';
import { mirrorReply } from '../../services/content';
import { ApiError, notFound, parse } from '../http';
import { api } from '../router';
import { pageOf, toApi } from '../shape';

const own = (db: Db, col: string, id: string, userId: string) => db.collection<StoredDoc>(col).findOne({ _id: id, userId });

// ── Moods ──
api.user('GET', '/me/moods', async ({ db, user, url }) => pageOf(db, 'moods', { userId: user._id }, url), ['client']);
api.user('POST', '/me/moods', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ mood: z.enum(['good', 'calm', 'stressed', 'anxious', 'sad']), note: z.string().max(1000).default('') }));
  return Response.json(await repository(db, 'moods').create({ userId: user._id, ...body }), { status: 201 });
}, ['client']);
api.user('PATCH', '/me/moods/:id', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ mood: z.enum(['good', 'calm', 'stressed', 'anxious', 'sad']), note: z.string().max(1000) }).partial());
  if (!(await own(db, 'moods', params.id, user._id))) throw notFound();
  return repository(db, 'moods').update(params.id, body).catch(asServiceError);
}, ['client']);
api.user('DELETE', '/me/moods/:id', async ({ db, user, params }) => {
  if (!(await own(db, 'moods', params.id, user._id))) throw notFound();
  await repository(db, 'moods').remove(params.id);
  return { ok: true };
}, ['client']);

// ── Goals ──
api.user('GET', '/me/goals', async ({ db, user, url }) => pageOf(db, 'goals', { userId: user._id }, url), ['client']);
api.user('POST', '/me/goals', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ title: z.string().trim().min(1, 'Required').max(200) }));
  return Response.json(await repository(db, 'goals').create({ userId: user._id, title: body.title, done: false }), { status: 201 });
}, ['client']);
api.user('PATCH', '/me/goals/:id', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ title: z.string().trim().min(1).max(200), done: z.boolean() }).partial());
  if (!(await own(db, 'goals', params.id, user._id))) throw notFound();
  return repository(db, 'goals').update(params.id, body).catch(asServiceError);
}, ['client']);
api.user('DELETE', '/me/goals/:id', async ({ db, user, params }) => {
  if (!(await own(db, 'goals', params.id, user._id))) throw notFound();
  await repository(db, 'goals').remove(params.id);
  return { ok: true };
}, ['client']);

// ── Journey: totals only, computed on the server ──
api.user('GET', '/me/journey', async ({ db, user }) => {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [moods, goals, sessions, assessments] = await Promise.all([
    db.collection('moods').aggregate<{ _id: string; n: number }>([{ $match: { userId: user._id, createdAt: { $gte: since } } }, { $group: { _id: '$mood', n: { $sum: 1 } } }]).toArray(),
    db.collection('goals').aggregate<{ _id: boolean; n: number }>([{ $match: { userId: user._id } }, { $group: { _id: '$done', n: { $sum: 1 } } }]).toArray(),
    db.collection('appointments').countDocuments({ clientId: user._id, status: 'completed' }),
    db.collection<StoredDoc>('assessments').find({ userId: user._id }).sort({ createdAt: -1 }).limit(10).toArray(),
  ]);
  return {
    moodsLast30Days: Object.fromEntries(moods.map((m) => [m._id, m.n])),
    goals: { done: goals.find((g) => g._id === true)?.n ?? 0, open: goals.find((g) => g._id !== true)?.n ?? 0 },
    sessionsCompleted: sessions,
    recentAssessments: assessments.map((a) => ({ id: a._id, type: a.type, score: a.score, band: a.band, createdAt: a.createdAt })),
  };
}, ['client']);

// ── Assessments: scored on the server from the definition the admin manages ──
export async function scoreAssessment(db: Db, type: string, answers: number[]) {
  const def = await db.collection<StoredDoc>('assessmentDefinitions').findOne({ _id: type, active: true });
  if (!def) throw new ApiError(404, 'This assessment isn’t available.');
  const questions = def.questions as string[];
  const values = new Set((def.options as { value: number }[]).map((o) => o.value));
  if (answers.length !== questions.length || answers.some((a) => !values.has(a))) throw new ApiError(400, 'Answer every question.', { answers: 'Incomplete' });
  const score = answers.reduce((s, a) => s + a, 0);
  const bands = def.bands as { max: number; label: string }[];
  const band = bands.find((b) => score <= b.max) ?? bands[bands.length - 1];
  const riskItem = def.riskItem as number | null | undefined;
  return { score, band: band.label, risk: riskItem != null && answers[riskItem] > 0 };
}

const answers = z.strictObject({ type: z.string().min(1), answers: z.array(z.number().int().min(0)).max(100) });

api.user('GET', '/me/assessments', async ({ db, user, url }) => pageOf(db, 'assessments', { userId: user._id }, url), ['client']);
api.user('POST', '/me/assessments', async ({ req, db, user }) => {
  const body = await parse(req, answers);
  const result = await scoreAssessment(db, body.type, body.answers);
  const saved = await repository(db, 'assessments').create({ userId: user._id, administeredBy: user._id, type: body.type, answers: body.answers, ...result }).catch(asServiceError);
  return Response.json(saved, { status: 201 });
}, ['client']);

// ── Mirror (rule-based replies; the AI version is "coming soon") ──
api.user('GET', '/me/mirror', async ({ db, user, url }) => pageOf(db, 'chats', { userId: user._id }, url), ['client']);
api.user('POST', '/me/mirror', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ text: z.string().trim().min(1).max(2000) }));
  const [lastAi] = await db.collection<StoredDoc>('chats').find({ userId: user._id, from: 'ai' }).sort({ createdAt: -1 }).limit(1).toArray();
  const mine = await repository(db, 'chats').create({ userId: user._id, from: 'user', text: body.text });
  let r: { text: string; crisis?: boolean; asksGoal?: boolean } = await mirrorReply(db, body.text, String(user.name).split(' ')[0]);
  let goal = null;
  // Goal-setting turn: Mirror asks for a goal, and the next message becomes a goal in My Journey.
  if (!r.crisis && lastAi?.asksGoal) {
    goal = await repository(db, 'goals').create({ userId: user._id, title: body.text.slice(0, 200), done: false });
    r = { text: `Wonderful — I've added "${body.text}" to your goals in My Journey. 🎯\n\nWhat's one tiny first step you could take toward it this week?` };
  } else if (!r.crisis && /(goal|intention|want to (start|change|improve))/i.test(body.text)) {
    r = { text: 'Setting a goal is a great step. Try making it specific and small enough to start this week — for example "walk for 10 minutes after lunch, 3 times this week".\n\nWhat goal would you like to set?', asksGoal: true };
  }
  const reply = await repository(db, 'chats').create({ userId: user._id, from: 'ai', text: r.text, ...(r.crisis ? { crisis: true } : {}), ...(r.asksGoal ? { asksGoal: true } : {}) });
  return Response.json({ message: mine, reply, goal }, { status: 201 });
}, ['client']);

api.user('DELETE', '/me/mirror', async ({ db, user }) => {
  const r = await db.collection('chats').deleteMany({ userId: user._id });
  return { deleted: r.deletedCount };
}, ['client']);

// ── Medications prescribed to me, adherence and reminders ──
api.user('GET', '/me/medications', async ({ db, user }) => {
  const today = todayKey();
  const meds = await db.collection<StoredDoc>('medications').find({ clientId: user._id }).sort({ status: 1, createdAt: -1 }).limit(50).toArray();
  const ids = meds.map((m) => m._id);
  const [logs, reminders, prescribers] = await Promise.all([
    db.collection<StoredDoc>('medLogs').find({ userId: user._id, medicationId: { $in: ids }, date: { $gte: new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10) } }).toArray(),
    db.collection<StoredDoc>('medReminders').find({ userId: user._id, medicationId: { $in: ids } }).toArray(),
    db.collection<StoredDoc>('users').find({ _id: { $in: meds.map((m) => String(m.proId)) } }, { projection: { name: 1, title: 1 } }).toArray(),
  ]);
  const byPro = Object.fromEntries(prescribers.map((p) => [p._id, { id: p._id, name: p.name, title: p.title }]));
  return {
    items: meds.map((m) => ({
      ...toApi(m),
      prescriber: byPro[String(m.proId)] ?? null,
      takenToday: logs.some((l) => l.medicationId === m._id && l.date === today),
      takenDates: logs.filter((l) => l.medicationId === m._id).map((l) => l.date).sort(), // last 30 days
      daysTakenLast30: logs.filter((l) => l.medicationId === m._id).length,
      reminder: toApi(reminders.find((r) => r.medicationId === m._id) ?? null),
    })),
  };
}, ['client']);

async function myMedication(db: Db, userId: string, id: string) {
  const m = await db.collection<StoredDoc>('medications').findOne({ _id: id, clientId: userId });
  if (!m) throw notFound();
  return m;
}

api.user('PUT', '/me/medications/:id/taken/:date', async ({ db, user, params }) => {
  const m = await myMedication(db, user._id, params.id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date) || params.date > todayKey()) throw new ApiError(400, 'Today or earlier.');
  if (!(await db.collection('medLogs').countDocuments({ userId: user._id, medicationId: m._id, date: params.date }))) {
    await repository(db, 'medLogs').create({ userId: user._id, medicationId: m._id, date: params.date });
  }
  return { taken: true };
}, ['client']);

api.user('DELETE', '/me/medications/:id/taken/:date', async ({ db, user, params }) => {
  await db.collection('medLogs').deleteMany({ userId: user._id, medicationId: params.id, date: params.date });
  return { taken: false };
}, ['client']);

api.user('PUT', '/me/medications/:id/reminder', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ enabled: z.boolean(), times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).max(6) }));
  const m = await myMedication(db, user._id, params.id);
  const existing = await db.collection<StoredDoc>('medReminders').findOne({ userId: user._id, medicationId: m._id });
  return existing
    ? repository(db, 'medReminders').update(existing._id, body)
    : repository(db, 'medReminders').create({ userId: user._id, medicationId: m._id, ...body });
}, ['client']);
