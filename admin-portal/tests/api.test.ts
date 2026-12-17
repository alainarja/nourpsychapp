// Contract tests for the app API (/api/v1). Every route is called through the real dispatcher
// against an in-memory MongoDB with the demo data; the last test checks no route was left untested.
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEV_CODE, usesDevCodes } from '../lib/api/codes';
import { dispatch, routeTable } from '../lib/api';
import { issueTokens } from '../lib/api/tokens';
import { getDb, getLiveDb, isDemoMode, setDemoMode } from '../lib/db/client';
import { DEMO_DB_NAME, isDemoDb } from '../lib/db/demo';
import { ensureIndexes } from '../lib/db/indexes';
import { sendEmail } from '../lib/email/send';
import { seedDatabase } from '../lib/db/seed';
import { setSuspended } from '../lib/services/accounts';
import { todayKey } from '../lib/services/common';

let server: MongoMemoryServer;
let client: MongoClient;
let db: Db;
const hit = new Set<string>();
const admin = { id: 'admin_1', name: 'Platform Admin' };

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  db = client.db('api');
  await ensureIndexes(db);
  await seedDatabase(db);
  // getDb() returns this database.
  (globalThis as unknown as { __stDb: unknown }).__stDb = Promise.resolve({ client, db, mode: 'memory', stop: async () => {} });
});
afterAll(async () => {
  await client?.close();
  await server?.stop();
});

type Res = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<Res> {
  hit.add(`${method} ${path.split('?')[0]}`);
  const res = await dispatch(new Request(`http://test.local/api/v1${path}`, {
    method,
    headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  }));
  return { status: res.status, body: await res.json() };
}
const tokenFor = async (id: string) => (await issueTokens(db, id)).accessToken;
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return todayKey(d); };
const notes = async (userId: string) => (await db.collection('notifications').find({ userId }).toArray()).map((n) => n.title);

async function freeSlot(token: string, proId: string, from = 2) {
  for (let i = from; i < from + 14; i++) {
    const r = await call('GET', `/pros/${proId}/slots?date=${addDays(i)}`, { token });
    if (r.body.slots?.length) return { date: addDays(i), time: r.body.slots[0] as string };
  }
  throw new Error('no free slot');
}

const PW = 'newpass123';

describe('auth', () => {
  it('signs up a client, verifies the email, accepts consents', async () => {
    const r = await call('POST', '/auth/sign-up', { body: { name: 'Test Client', email: 'Test.Client@Example.com', password: PW, role: 'client' } });
    expect(r.status).toBe(201);
    expect(r.body.user).toMatchObject({ email: 'test.client@example.com', role: 'client', emailVerified: false });
    expect(r.body.user.password).toBeUndefined();
    const token = r.body.accessToken;
    expect((await call('POST', '/auth/sign-up', { body: { name: 'X', email: 'test.client@example.com', password: PW, role: 'client' } })).status).toBe(409);
    expect((await call('POST', '/auth/sign-up', { body: { name: 'X', email: 'weak@example.com', password: 'short', role: 'client' } })).body.fields.password).toBeTruthy();

    expect((await call('POST', '/auth/verify-email/resend', { token })).status).toBe(200);
    expect((await call('POST', '/auth/verify-email', { token, body: { code: '000000' } })).status).toBe(400);
    expect((await call('POST', '/auth/verify-email', { token, body: { code: DEV_CODE } })).status).toBe(200);

    const me = await call('GET', '/me', { token });
    expect(me.body.user.emailVerified).toBe(true);
    expect(me.body.consentsNeeded.map((c: { key: string }) => c.key)).toContain('terms');
    expect((await call('POST', '/me/consents', { token, body: { consents: { terms: true } } })).status).toBe(400);
    const all = Object.fromEntries(me.body.consentsNeeded.map((c: { key: string }) => [c.key, true]));
    expect((await call('POST', '/me/consents', { token, body: { consents: all } })).status).toBe(200);
    expect((await call('GET', '/me', { token })).body.consentsNeeded).toEqual([]);
  });

  it('creates a therapist sign-up as pending and keeps them out of the directory', async () => {
    const r = await call('POST', '/auth/sign-up', { body: { name: 'New Pro', email: 'newpro@example.com', password: PW, role: 'pro', proType: 'psychiatrist' } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ pendingApproval: true, user: { verified: false, verificationStatus: 'not_submitted' } });
    const pro = r.body.accessToken;
    // Can't inject approval through sign-up or the profile.
    expect((await call('POST', '/auth/sign-up', { body: { name: 'Sneaky', email: 's@example.com', password: PW, role: 'pro', verified: true } })).status).toBe(400);
    expect((await call('PATCH', '/me', { token: pro, body: { verified: true } })).status).toBe(400);
    expect((await call('POST', '/pro/products', { token: pro, body: { category: 'resource', title: 'X', price: 1 } })).status).toBe(403);

    const v = await call('POST', '/pro/verification', { token: pro, body: { license: 'LB-1', documents: [{ type: 'license', name: 'license.pdf' }] } });
    expect(v.body.verificationStatus).toBe('pending');
    const clientToken = await tokenFor('client_sara');
    const list = await call('GET', '/pros?limit=50', { token: clientToken });
    const ids = list.body.items.map((p: { id: string }) => p.id);
    expect(ids).not.toContain(r.body.user.id);
    expect(ids).not.toContain('pro_yara'); // unapproved in the seed
    expect((await call('GET', `/pros/${r.body.user.id}`, { token: clientToken })).status).toBe(404);
    expect(list.body.items[0].email).toBeUndefined();
  });

  it('signs in, refreshes (rotating), signs out', async () => {
    expect((await call('POST', '/auth/sign-in', { body: { email: 'test.client@example.com', password: 'wrong' } })).status).toBe(401);
    const r = await call('POST', '/auth/sign-in', { body: { email: 'TEST.client@example.com', password: PW } });
    expect(r.status).toBe(200);
    const next = await call('POST', '/auth/refresh', { body: { refreshToken: r.body.refreshToken } });
    expect(next.body.accessToken).toBeTruthy();
    expect((await call('POST', '/auth/refresh', { body: { refreshToken: r.body.refreshToken } })).status).toBe(401); // old one is spent
    expect((await call('GET', '/me', { token: r.body.accessToken })).status).toBe(401); // old access token replaced
    expect((await call('POST', '/auth/sign-out', { token: next.body.accessToken })).status).toBe(200);
    expect((await call('GET', '/me', { token: next.body.accessToken })).status).toBe(401);
  });

  it('refuses admin accounts and locks out repeated failures', async () => {
    expect((await call('POST', '/auth/sign-in', { body: { email: 'admin@demo.com', password: 'demo123' } })).status).toBe(401);
    for (let i = 0; i < 5; i++) await call('POST', '/auth/sign-in', { body: { email: 'nobody@example.com', password: 'x' } });
    expect((await call('POST', '/auth/sign-in', { body: { email: 'nobody@example.com', password: 'x' } })).status).toBe(429);
  });

  it('asks for a code when two-step sign-in is on', async () => {
    const { accessToken } = (await call('POST', '/auth/sign-in', { body: { email: 'test.client@example.com', password: PW } })).body;
    expect((await call('PUT', '/auth/two-factor', { token: accessToken, body: { enabled: true, password: 'wrong' } })).status).toBe(400);
    expect((await call('PUT', '/auth/two-factor', { token: accessToken, body: { enabled: true, password: PW } })).body.twoFactor).toBe(true);
    const r = await call('POST', '/auth/sign-in', { body: { email: 'test.client@example.com', password: PW } });
    expect(r.body).toMatchObject({ needsTwoFactor: true });
    expect(r.body.accessToken).toBeUndefined();
    expect((await call('POST', '/auth/two-factor', { body: { challengeId: r.body.challengeId, code: '111111' } })).status).toBe(400);
    const ok = await call('POST', '/auth/two-factor', { body: { challengeId: r.body.challengeId, code: DEV_CODE } });
    expect(ok.body.accessToken).toBeTruthy();
    await call('PUT', '/auth/two-factor', { token: ok.body.accessToken, body: { enabled: false, password: PW } });
  });

  it('resets and changes the password, signing out other devices', async () => {
    const other = (await call('POST', '/auth/sign-in', { body: { email: 'test.client@example.com', password: PW } })).body.accessToken;
    expect((await call('POST', '/auth/forgot-password', { body: { email: 'not-registered@example.com' } })).status).toBe(200);
    expect((await call('POST', '/auth/forgot-password', { body: { email: 'test.client@example.com' } })).status).toBe(200);
    expect((await call('POST', '/auth/reset-password', { body: { email: 'test.client@example.com', code: '999999', password: 'another123' } })).status).toBe(400);
    expect((await call('POST', '/auth/reset-password', { body: { email: 'test.client@example.com', code: DEV_CODE, password: 'another123' } })).status).toBe(200);
    expect((await call('GET', '/me', { token: other })).status).toBe(401);

    const t = (await call('POST', '/auth/sign-in', { body: { email: 'test.client@example.com', password: 'another123' } })).body.accessToken;
    const second = (await call('POST', '/auth/sign-in', { body: { email: 'test.client@example.com', password: 'another123' } })).body.accessToken;
    expect((await call('POST', '/auth/change-password', { token: t, body: { current: 'nope', password: PW } })).status).toBe(400);
    const changed = await call('POST', '/auth/change-password', { token: t, body: { current: 'another123', password: PW } });
    expect(changed.body.accessToken).toBeTruthy();
    expect((await call('GET', '/me', { token: second })).status).toBe(401);
    expect((await call('GET', '/me', { token: changed.body.accessToken })).status).toBe(200);
  });

  it('lets an admin-added therapist set a password with the setup code', async () => {
    const { createTherapist } = await import('../lib/services/therapists');
    const { setup } = await createTherapist(db, admin, {
      name: 'Added Pro', email: 'added@example.com', proType: 'psychologist', title: 'Psychologist', about: 'About', specialties: ['Grief & loss'], services: ['Individual therapy'],
      ageGroups: ['adults'], modalities: ['CBT'], gender: 'female', location: 'Beirut', languages: ['English'], sessionTypes: ['online'], price: 60, sessionLength: 45,
      cancellationHours: 24, availability: { 0: [], 1: ['10:00'], 2: [], 3: [], 4: [], 5: [], 6: [] },
    }) as { setup: { code: string } };
    expect((await call('POST', '/auth/sign-in', { body: { email: 'added@example.com', password: 'whatever1' } })).body.fields?.code).toBe('setup_required');
    expect((await call('POST', '/auth/setup-code', { body: { email: 'added@example.com', code: 'WRONG-CODE', password: PW } })).status).toBe(400);
    const r = await call('POST', '/auth/setup-code', { body: { email: 'added@example.com', code: setup.code, password: PW } });
    expect(r.body.user).toMatchObject({ verified: true, emailVerified: true });
    expect((await call('POST', '/auth/sign-in', { body: { email: 'added@example.com', password: PW } })).status).toBe(200);
  });

  it('ends app sessions when an account is suspended', async () => {
    const token = await tokenFor('client_rami');
    expect((await call('GET', '/me', { token })).status).toBe(200);
    await setSuspended(db, admin, 'client_rami', true, 'test');
    expect((await call('GET', '/me', { token })).status).toBe(401);
    expect(await db.collection('appSessions').countDocuments({ userId: 'client_rami' })).toBe(0);
    await setSuspended(db, admin, 'client_rami', false);
  });

  it('rejects requests without a valid token, bad input and unknown routes', async () => {
    expect((await call('GET', '/me')).status).toBe(401);
    expect((await call('GET', '/me', { token: 'garbage' })).status).toBe(401);
    expect((await call('GET', '/nope')).status).toBe(404);
    expect((await call('DELETE', '/auth/sign-in')).status).toBe(405);
    expect((await call('POST', '/auth/sign-in', { body: { email: 'bad' } })).body.fields).toMatchObject({ email: expect.any(String), password: expect.any(String) });
  });
});

describe('profile and notifications', () => {
  it('updates only the fields a role may change; stores only the IBAN’s last 4 digits', async () => {
    const pro = await tokenFor('pro_nour');
    const r = await call('PATCH', '/me', { token: pro, body: { about: 'Hello', payoutMethod: { holder: 'N F', bank: 'Bank', iban: 'LB62 0999 0000 0001 0019 0122 9114', country: 'LB' } } });
    expect(r.body.user).toMatchObject({ about: 'Hello', payoutMethod: { ibanLast4: '9114' } });
    expect(JSON.stringify(await db.collection('users').findOne({ _id: 'pro_nour' as never }))).not.toContain('0999');
    expect((await call('PATCH', '/me', { token: pro, body: { rating: 5 } })).status).toBe(400);
    expect((await call('PATCH', '/me', { token: pro, body: { sessionCommissionRate: 0 } })).status).toBe(400);
    expect((await call('PATCH', '/me', { token: await tokenFor('client_sara'), body: { price: 1 } })).status).toBe(400);
  });

  it('pages notifications, marks one and all as read, never another user’s', async () => {
    const { notify } = await import('../lib/services/common');
    await notify(db, 'client_sara', { title: 'One' });
    await notify(db, 'client_sara', { title: 'Two' });
    const token = await tokenFor('client_sara');
    const page = await call('GET', '/me/notifications?limit=1', { token });
    expect(page.body.items).toHaveLength(1);
    const next = await call('GET', `/me/notifications?limit=1&before=${encodeURIComponent(page.body.next)}`, { token });
    expect(next.body.items[0]?.id).not.toBe(page.body.items[0].id);
    expect((await call('POST', `/me/notifications/${page.body.items[0].id}/read`, { token })).status).toBe(200);
    const theirs = await db.collection('notifications').findOne({ userId: 'client_bella' });
    expect((await call('POST', `/me/notifications/${theirs!._id}/read`, { token })).status).toBe(404);
    await call('POST', '/me/notifications/read-all', { token });
    expect((await call('GET', '/me/notifications', { token })).body.unread).toBe(0);
  });
});

describe('booking and sessions', () => {
  it('books an unpaid session in a free slot; a taken slot is refused', async () => {
    const token = await tokenFor('client_sara');
    const pro = await call('GET', '/pros/pro_sarah', { token });
    expect(pro.body.pro.name).toBeTruthy();
    expect((await call('GET', '/pros/pro_sarah/slots', { token })).status).toBe(400);
    const month = await call('GET', `/pros/pro_sarah/slots?from=${addDays(0)}&days=31`, { token });
    expect(Object.keys(month.body.days)).toHaveLength(31);
    expect((await call('GET', '/pros/pro_sarah/slots?days=40', { token })).status).toBe(400);
    expect(pro.body.canMessage).toBe(false);
    const slot = await freeSlot(token, 'pro_sarah');
    const r = await call('POST', '/appointments', { token, body: { proId: 'pro_sarah', ...slot, mode: 'online' } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'booked', paymentStatus: 'unpaid', pay: { status: 'unpaid', outstanding: r.body.price } });
    expect(await notes('pro_sarah')).toContain('New booking');
    expect((await call('POST', '/appointments', { token: await tokenFor('client_omar'), body: { proId: 'pro_sarah', ...slot, mode: 'online' } })).status).toBe(409);
    expect((await call('POST', '/appointments', { token, body: { proId: 'pro_yara', ...slot, mode: 'online' } })).status).toBe(404);
    expect((await call('GET', `/appointments/${r.body.id}`, { token: await tokenFor('client_omar') })).status).toBe(404);
    expect((await call('GET', `/appointments/${r.body.id}`, { token: await tokenFor('pro_sarah') })).body.with.id).toBe('client_sara');
  });

  it('covers an employee’s session through their employer’s plan', async () => {
    const token = await tokenFor('client_bella');
    const me = await call('GET', '/me', { token });
    expect(me.body.employerPlan).toMatchObject({ orgName: expect.any(String), sessionsUsed: 2 });
    const covered = await call('GET', '/pros?covered=1', { token });
    expect(covered.body.items.every((p: { coveredByEmployer: boolean }) => p.coveredByEmployer)).toBe(true);
    const slot = await freeSlot(token, 'pro_nour');
    const r = await call('POST', '/appointments', { token, body: { proId: 'pro_nour', ...slot, mode: 'online' } });
    expect(r.body).toMatchObject({ paymentStatus: 'paid', amountDue: 0, payment: { coveredBy: 'org_acme' } });
    expect((await db.collection('orgMembers').findOne({ _id: 'om_1' as never }))!.sessionsUsed).toBe(3);
    const c = await call('POST', `/appointments/${r.body.id}/cancel`, { token, body: {} });
    expect(c.body).toMatchObject({ status: 'cancelled', cancelledBy: 'client', coverageReturned: true });
    expect((await db.collection('orgMembers').findOne({ _id: 'om_1' as never }))!.sessionsUsed).toBe(2);
  });

  it('lists my sessions, cancels (telling only the other person) and reschedules once', async () => {
    const token = await tokenFor('client_omar');
    const up = await call('GET', '/me/appointments', { token });
    expect(up.body.items.length).toBeGreaterThan(0);
    expect(up.body.items.every((a: { clientId: string }) => a.clientId === 'client_omar')).toBe(true);
    const past = await call('GET', '/me/appointments?when=past', { token });
    expect(past.body.items.every((a: { clientId: string }) => a.clientId === 'client_omar')).toBe(true);

    const slot = await freeSlot(token, 'pro_nour', 3);
    const booked = (await call('POST', '/appointments', { token, body: { proId: 'pro_nour', ...slot, mode: 'online' } })).body;
    const before = { client: (await notes('client_omar')).length, pro: (await notes('pro_nour')).length };
    const to = await freeSlot(token, 'pro_nour', 6);
    const moved = await call('POST', `/appointments/${booked.id}/reschedule`, { token, body: to });
    expect(moved.body).toMatchObject({ date: to.date, time: to.time, rescheduledFrom: slot, paymentStatus: 'unpaid' });
    expect((await notes('pro_nour')).length).toBe(before.pro + 1);
    expect((await notes('client_omar')).length).toBe(before.client);
    expect((await call('POST', `/appointments/${booked.id}/reschedule`, { token, body: { date: addDays(4), time: '03:00' } })).status).toBe(409);

    const pro = await tokenFor('pro_nour');
    const c = await call('POST', `/appointments/${booked.id}/cancel`, { token: pro, body: {} });
    expect(c.status).toBe(400); // a therapist must give a reason
    const ok = await call('POST', `/appointments/${booked.id}/cancel`, { token: pro, body: { reason: 'Unwell' } });
    expect(ok.body.cancelledBy).toBe('pro');
    expect((await notes('client_omar')).at(-1)).toBe('Session cancelled');
  });

  it('lets the therapist complete a session and record money received; the client reviews it', async () => {
    const pro = await tokenFor('pro_nour');
    const id = 'appt_pro_nour_client_sara_0_10:00';
    expect((await call('POST', `/appointments/${encodeURIComponent(id)}/complete`, { token: await tokenFor('client_sara') })).status).toBe(403);
    const done = await call('POST', `/appointments/${encodeURIComponent(id)}/complete`, { token: pro });
    expect(done.body.status).toBe('completed');
    const p1 = await call('POST', `/appointments/${encodeURIComponent(id)}/payments`, { token: pro, body: { amount: 20, method: 'cash' } });
    expect(p1.body).toMatchObject({ receivedBy: 'therapist', amount: 20 });
    expect((await call('GET', `/appointments/${encodeURIComponent(id)}`, { token: pro })).body.pay.status).toBe('partially_paid');
    expect((await call('POST', `/appointments/${encodeURIComponent(id)}/payments`, { token: await tokenFor('pro_sarah'), body: { amount: 5, method: 'cash' } })).status).toBe(404);
    expect((await call('DELETE', `/payments/${p1.body.id}`, { token: await tokenFor('pro_sarah') })).status).toBe(400);
    expect((await call('DELETE', `/payments/${p1.body.id}`, { token: pro })).status).toBe(200);

    const client = await tokenFor('client_sara');
    const rev = await call('POST', `/appointments/${encodeURIComponent(id)}/review`, { token: client, body: { rating: 4, text: 'Helpful', anonymous: true } });
    expect(rev.status).toBe(201);
    expect((await call('POST', `/appointments/${encodeURIComponent(id)}/review`, { token: client, body: { rating: 5 } })).status).toBe(409);
    const reviews = await call('GET', '/pro/reviews', { token: pro });
    const mine = reviews.body.items.find((r: { id: string }) => r.id === rev.body.id);
    expect(mine.clientId).toBeUndefined(); // anonymous stays anonymous
    expect((await call('PUT', `/pro/reviews/${rev.body.id}/reply`, { token: pro, body: { reply: 'Thank you' } })).body.reply).toBe('Thank you');
    expect((await call('PUT', `/pro/reviews/${rev.body.id}/reply`, { token: await tokenFor('pro_sarah'), body: { reply: 'x' } })).status).toBe(404);
    const profile = await call('GET', '/pros/pro_nour', { token: client });
    expect(profile.body.reviews.find((r: { id: string }) => r.id === rev.body.id).by).toBe('Anonymous');
  });

  it('records a refund request only for the client’s own paid session', async () => {
    const open = await db.collection('refundRequests').distinct('targetId', { status: 'open' });
    const paid = await db.collection('appointments').findOne({ clientId: 'client_omar', status: 'completed', amountReceived: { $gt: 0 }, _id: { $nin: open } });
    const r = await call('POST', '/refund-requests', { token: await tokenFor('client_omar'), body: { kind: 'session', targetId: paid!._id, reason: 'Left early' } });
    expect(r.status).toBe(201);
    expect((await call('POST', '/refund-requests', { token: await tokenFor('client_sara'), body: { kind: 'session', targetId: paid!._id, reason: 'x' } })).status).toBe(400);
    expect((await call('GET', '/me/refund-requests', { token: await tokenFor('client_omar') })).body.items.some((x: { id: string }) => x.id === r.body.id)).toBe(true);
  });

  it('keeps favorites per client', async () => {
    const token = await tokenFor('client_layla');
    await call('PUT', '/me/favorites/pro_sarah', { token });
    expect((await call('GET', '/me/favorites', { token })).body.items.map((p: { id: string }) => p.id)).toEqual(['pro_sarah']);
    expect((await call('GET', '/pros/pro_sarah', { token })).body.isFavorite).toBe(true);
    await call('DELETE', '/me/favorites/pro_sarah', { token });
    expect((await call('GET', '/me/favorites', { token })).body.items).toEqual([]);
    expect((await call('PUT', '/me/favorites/pro_yara', { token })).status).toBe(404);
  });
});

describe('messages and reports', () => {
  it('only allows messaging between people with a session together', async () => {
    const sara = await tokenFor('client_sara');
    expect((await call('POST', '/messages/pro_karim', { token: sara, body: { text: 'Hi' } })).status).toBe(403);
    const sent = await call('POST', '/messages/pro_nour', { token: sara, body: { text: 'See you soon' } });
    expect(sent.status).toBe(201);
    const pro = await tokenFor('pro_nour');
    const threads = await call('GET', '/me/threads', { token: pro });
    const t = threads.body.items.find((x: { with: { id: string } }) => x.with.id === 'client_sara');
    expect(t).toMatchObject({ last: { text: 'See you soon', fromMe: false } });
    expect(t.unread).toBeGreaterThan(0);
    const conv = await call('GET', '/messages/client_sara?limit=5', { token: pro });
    expect(conv.body.canReply).toBe(true);
    expect(conv.body.items[0].text).toBe('See you soon');
    await call('POST', '/messages/client_sara/read', { token: pro });
    expect((await call('GET', '/me/threads', { token: pro })).body.items.find((x: { with: { id: string } }) => x.with.id === 'client_sara').unread).toBe(0);
    expect((await call('GET', '/me/threads', { token: await tokenFor('org_acme') })).status).toBe(403);
  });

  it('respects notification preferences', async () => {
    const pro = await tokenFor('pro_nour');
    await call('PATCH', '/me', { token: await tokenFor('client_sara'), body: { notificationPrefs: { messages: false } } });
    const before = (await notes('client_sara')).length;
    await call('POST', '/messages/client_sara', { token: pro, body: { text: 'Quiet please' } });
    expect((await notes('client_sara')).length).toBe(before);
  });

  it('accepts reports of things the reporter can see, once', async () => {
    const msg = await db.collection('messages').findOne({ toId: 'client_sara' });
    const sara = await tokenFor('client_sara');
    expect((await call('POST', '/reports', { token: sara, body: { type: 'message', targetId: msg!._id, reason: 'Rude' } })).status).toBe(201);
    expect((await call('POST', '/reports', { token: sara, body: { type: 'message', targetId: msg!._id, reason: 'Rude' } })).status).toBe(409);
    const other = await db.collection('messages').findOne({ toId: { $ne: 'client_sara' } });
    expect((await call('POST', '/reports', { token: sara, body: { type: 'message', targetId: other!._id, reason: 'x' } })).status).toBe(403);
  });
});

describe('marketplace', () => {
  it('lists approved products only and sells them as unpaid orders', async () => {
    const client = await tokenFor('client_omar');
    const list = await call('GET', '/products?limit=50', { token: client });
    const ids = list.body.items.map((p: { id: string }) => p.id);
    expect(ids).not.toContain('prod_4'); // pending review
    expect(list.body.items[0].reviewStatus).toBeUndefined();
    expect((await call('GET', '/products/prod_4', { token: client })).status).toBe(404);
    expect((await call('GET', '/products/prod_4', { token: await tokenFor('pro_nour') })).status).toBe(200); // the seller sees it
    const buy = await call('POST', '/products/prod_1/purchase', { token: client });
    expect(buy.body).toMatchObject({ order: { paymentStatus: 'unpaid', amountReceived: 0 }, pay: { outstanding: 18 } });
    expect((await call('POST', '/products/prod_1/purchase', { token: client })).status).toBe(409);
    expect((await call('GET', '/products/prod_1', { token: client })).body.purchased).toBe(true);
    const purchases = await call('GET', '/me/purchases', { token: client });
    expect(purchases.body.items.every((o: { buyerId: string }) => o.buyerId === 'client_omar')).toBe(true);

    const seller = await tokenFor('pro_sarah');
    const sales = await call('GET', '/pro/sales', { token: seller });
    expect(sales.body.items.find((o: { id: string }) => o.id === buy.body.order.id).buyerName).toBeTruthy();
    expect((await call('POST', `/orders/${buy.body.order.id}/payments`, { token: seller, body: { amount: 18, method: 'bank_transfer' } })).status).toBe(201);
    expect((await call('POST', `/orders/${buy.body.order.id}/payments`, { token: await tokenFor('pro_nour'), body: { amount: 1, method: 'cash' } })).status).toBe(400);
  });

  it('sends a therapist’s new or edited product to review', async () => {
    const pro = await tokenFor('pro_nour');
    const created = await call('POST', '/pro/products', { token: pro, body: { category: 'resource', title: 'Sleep guide', price: 9 } });
    expect(created.body).toMatchObject({ reviewStatus: 'pending', sellerId: 'pro_nour' });
    const edited = await call('PATCH', '/pro/products/prod_6', { token: pro, body: { price: 30 } });
    expect(edited.body).toMatchObject({ reviewStatus: 'pending', price: 30 });
    expect((await call('PATCH', '/pro/products/prod_1', { token: pro, body: { price: 1 } })).status).toBe(404);
    expect((await call('PUT', `/pro/products/${created.body.id}/published`, { token: pro, body: { published: false } })).body.published).toBe(false);
    expect((await call('GET', '/pro/products', { token: pro })).body.items.every((p: { sellerId: string }) => p.sellerId === 'pro_nour')).toBe(true);
    expect((await call('DELETE', '/pro/products/prod_6', { token: pro })).status).toBe(409); // has orders
    expect((await call('DELETE', `/pro/products/${created.body.id}`, { token: pro })).status).toBe(200);
  });
});

describe('wellbeing (client)', () => {
  it('keeps moods and goals per client', async () => {
    const token = await tokenFor('client_hadi');
    const mood = await call('POST', '/me/moods', { token, body: { mood: 'calm', note: 'ok' } });
    expect(mood.status).toBe(201);
    expect((await call('GET', '/me/moods', { token })).body.items[0].id).toBe(mood.body.id);
    expect((await call('DELETE', `/me/moods/${mood.body.id}`, { token: await tokenFor('client_sara') })).status).toBe(404);
    expect((await call('DELETE', `/me/moods/${mood.body.id}`, { token })).status).toBe(200);
    const goal = await call('POST', '/me/goals', { token, body: { title: 'Walk daily' } });
    expect((await call('PATCH', `/me/goals/${goal.body.id}`, { token, body: { done: true } })).body.done).toBe(true);
    expect((await call('GET', '/me/goals', { token })).body.items.some((g: { id: string }) => g.id === goal.body.id)).toBe(true);
    expect((await call('GET', '/me/journey', { token })).body.goals.done).toBeGreaterThan(0);
    expect((await call('DELETE', `/me/goals/${goal.body.id}`, { token })).status).toBe(200);
    expect((await call('GET', '/me/moods', { token: await tokenFor('pro_nour') })).status).toBe(403);
  });

  it('scores assessments on the server and flags risk', async () => {
    const token = await tokenFor('client_hadi');
    expect((await call('POST', '/me/assessments', { token, body: { type: 'phq-9', answers: [1, 1] } })).status).toBe(400);
    const r = await call('POST', '/me/assessments', { token, body: { type: 'phq-9', answers: [3, 3, 3, 3, 3, 3, 3, 3, 1] } });
    expect(r.body).toMatchObject({ score: 25, risk: true });
    expect((await call('GET', '/me/assessments', { token })).body.items[0].id).toBe(r.body.id);
  });

  it('answers in Mirror with the managed rules', async () => {
    const token = await tokenFor('client_hadi');
    const r = await call('POST', '/me/mirror', { token, body: { text: 'I feel anxious about work' } });
    expect(r.body.reply).toMatchObject({ from: 'ai', text: expect.any(String) });
    expect((await call('GET', '/me/mirror', { token })).body.items).toHaveLength(2);
  });

  it('turns the answer to Mirror’s goal question into a goal', async () => {
    const token = await tokenFor('client_hadi');
    const ask = await call('POST', '/me/mirror', { token, body: { text: 'I want to set a goal' } });
    expect(ask.body.reply.asksGoal).toBe(true);
    const r = await call('POST', '/me/mirror', { token, body: { text: 'Walk 10 minutes a day' } });
    expect(r.body.goal).toMatchObject({ title: 'Walk 10 minutes a day', done: false });
    const goals = await call('GET', '/me/goals', { token });
    expect(goals.body.items.some((g: { title: string }) => g.title === 'Walk 10 minutes a day')).toBe(true);
  });

  it('tracks medication adherence and reminders for the client’s own medications', async () => {
    const karim = await tokenFor('pro_karim');
    const med = await call('POST', '/pro/clients/client_hadi/medications', { token: karim, body: { name: 'Sertraline', dose: '50 mg', frequency: 'Daily' } });
    expect(med.status).toBe(201);
    const token = await tokenFor('client_hadi');
    await call('PUT', `/me/medications/${med.body.id}/taken/${todayKey()}`, { token });
    let list = await call('GET', '/me/medications', { token });
    expect(list.body.items.find((m: { id: string }) => m.id === med.body.id).takenToday).toBe(true);
    await call('DELETE', `/me/medications/${med.body.id}/taken/${todayKey()}`, { token });
    expect((await call('PUT', `/me/medications/${med.body.id}/taken/${addDays(2)}`, { token })).status).toBe(400);
    expect((await call('PUT', `/me/medications/${med.body.id}/reminder`, { token, body: { enabled: true, times: ['08:00'] } })).body.times).toEqual(['08:00']);
    list = await call('GET', '/me/medications', { token });
    expect(list.body.items.find((m: { id: string }) => m.id === med.body.id)).toMatchObject({ takenToday: false, reminder: { enabled: true } });
    expect((await call('PUT', `/me/medications/${med.body.id}/reminder`, { token: await tokenFor('client_sara'), body: { enabled: true, times: [] } })).status).toBe(404);
  });
});

describe('therapist area', () => {
  it('shows a therapist only their own clients and records', async () => {
    const nour = await tokenFor('pro_nour');
    const clients = await call('GET', '/pro/clients', { token: nour });
    expect(clients.body.items.map((c: { id: string }) => c.id)).toContain('client_sara');
    expect((await call('GET', '/pro/clients/client_sara', { token: await tokenFor('pro_karim') })).status).toBe(404);
    const note = await call('POST', '/pro/clients/client_sara/notes', { token: nour, body: { text: 'Progressing well' } });
    expect(note.status).toBe(201);
    expect((await call('PATCH', `/pro/notes/${note.body.id}`, { token: nour, body: { text: 'Updated' } })).body.text).toBe('Updated');
    expect((await call('PATCH', `/pro/notes/${note.body.id}`, { token: await tokenFor('pro_karim'), body: { text: 'x' } })).status).toBe(404);
    const detail = await call('GET', '/pro/clients/client_sara', { token: nour });
    expect(detail.body.notes.every((n: { proId: string }) => n.proId === 'pro_nour')).toBe(true);
    expect(detail.body.client.email).toBeUndefined();
    expect((await call('DELETE', `/pro/notes/${note.body.id}`, { token: nour })).status).toBe(200);
    expect((await call('PUT', '/pro/clients/client_sara/clinical-profile', { token: nour, body: { allergies: 'None', conditions: '' } })).body.allergies).toBe('None');
    expect((await call('POST', '/pro/clients/client_sara/assessments', { token: nour, body: { type: 'gad-7', answers: [0, 0, 0, 0, 0, 0, 0] } })).body).toMatchObject({ administeredBy: 'pro_nour', score: 0 });
    expect((await call('GET', '/pro/clients', { token: await tokenFor('client_sara') })).status).toBe(403);
  });

  it('limits medications and prescriptions to psychiatrists', async () => {
    const nour = await tokenFor('pro_nour');
    expect((await call('POST', '/pro/clients/client_sara/medications', { token: nour, body: { name: 'X', dose: '1', frequency: 'd' } })).status).toBe(403);
    const karim = await tokenFor('pro_karim');
    const rx = await call('POST', '/pro/clients/client_hadi/prescriptions', { token: karim, body: { medication: 'Sertraline', dose: '50 mg', quantity: 30, refills: 1, pharmacy: '' } });
    expect(rx.body.status).toBe('draft');
    expect((await call('POST', `/pro/prescriptions/${rx.body.id}/send`, { token: karim })).status).toBe(400);
    const med = (await db.collection('medications').findOne({ proId: 'pro_karim', clientId: 'client_hadi' }))!;
    const stopped = await call('PATCH', `/pro/medications/${med._id}`, { token: karim, body: { status: 'stopped' } });
    expect(stopped.body).toMatchObject({ status: 'stopped', endDate: addDays(0) });
    expect(await notes('client_hadi')).toContain('Medication stopped');
    await db.collection('prescriptions').updateOne({ _id: rx.body.id }, { $set: { pharmacy: 'City Pharmacy' } });
    expect((await call('POST', `/pro/prescriptions/${rx.body.id}/send`, { token: karim })).body.status).toBe('sent');
    expect((await call('DELETE', `/pro/prescriptions/${rx.body.id}`, { token: karim })).status).toBe(409); // sent ones stay
    const draft = await call('POST', '/pro/clients/client_hadi/prescriptions', { token: karim, body: { medication: 'X', dose: '1', quantity: 1, refills: 0 } });
    expect((await call('DELETE', `/pro/prescriptions/${draft.body.id}`, { token: karim })).body.ok).toBe(true);
    expect((await call('POST', '/pro/clients/client_sara/prescriptions', { token: karim, body: { medication: 'X', dose: '1', quantity: 1, refills: 0 } })).status).toBe(404);
  });

  it('gives the dashboard, calendar and earnings', async () => {
    const nour = await tokenFor('pro_nour');
    const dash = await call('GET', '/pro/dashboard', { token: nour });
    expect(dash.body.approval.verified).toBe(true);
    expect(dash.body).toMatchObject({ activeClients: expect.any(Number), sessionsThisWeek: expect.any(Number), bookedThisMonth: expect.any(Number) });
    const growth = await call('GET', '/pro/growth', { token: nour });
    expect(growth.body.months).toHaveLength(6);
    expect(growth.body).toMatchObject({ cancellationRate: expect.any(Number), sales: expect.any(Number) });
    const clients = await call('GET', '/pro/clients', { token: nour });
    expect(clients.body.items[0]).toMatchObject({ active: expect.any(Boolean) });
    const cal = await call('GET', `/pro/calendar?from=${addDays(-7)}&to=${addDays(7)}`, { token: nour });
    expect(cal.body.items.every((a: { proId: string }) => a.proId === 'pro_nour')).toBe(true);
    expect((await call('GET', `/pro/calendar?from=${addDays(0)}&to=${addDays(100)}`, { token: nour })).status).toBe(400);
    const earn = await call('GET', '/pro/earnings', { token: nour });
    expect(earn.body.earnings).toMatchObject({ balance: expect.any(Number), sessions: expect.any(Object) });
  });
});

describe('organization area', () => {
  it('shows totals only, never who booked', async () => {
    const org = await tokenFor('org_acme');
    const dash = await call('GET', '/org/dashboard', { token: org });
    expect(dash.body.members.active).toBe(3);
    expect(dash.body.sessions.used).toBe(7);
    expect(dash.body.engagedMembers).toBeNull(); // fewer than 5 active members
    expect(JSON.stringify(dash.body)).not.toMatch(/client_bella|Bella|appt_/);
    const members = await call('GET', '/org/members', { token: org });
    expect(members.body.items[0].sessionsUsed).toBeUndefined();
    expect((await call('GET', '/me/appointments', { token: org })).status).toBe(403);
    expect((await call('GET', '/org/providers', { token: org })).body.items.map((p: { id: string }) => p.id).sort()).toEqual(['pro_karim', 'pro_nour', 'pro_sarah']);
  });

  it('manages its own members within its seats', async () => {
    const org = await tokenFor('org_acme');
    const m = await call('POST', '/org/members', { token: org, body: { name: 'New Hire', email: 'hire@acme.demo', department: 'Ops' } });
    expect(m.body.status).toBe('invited');
    expect((await call('PUT', `/org/members/${m.body.id}/active`, { token: org, body: { active: false } })).status).toBe(200);
    expect((await call('DELETE', `/org/members/${m.body.id}`, { token: org })).status).toBe(200);
    expect((await call('GET', '/org/dashboard', { token: await tokenFor('client_bella') })).status).toBe(403);
  });
});

describe('account deletion', () => {
  it('needs the password and removes the account', async () => {
    const r = await call('POST', '/auth/sign-up', { body: { name: 'Leaving', email: 'leaving@example.com', password: PW, role: 'client' } });
    expect((await call('DELETE', '/me', { token: r.body.accessToken, body: { password: 'wrong' } })).status).toBe(400);
    expect((await call('DELETE', '/me', { token: r.body.accessToken, body: { password: PW } })).status).toBe(200);
    expect(await db.collection('users').countDocuments({ email: 'leaving@example.com' })).toBe(0);
    expect((await call('GET', '/me', { token: r.body.accessToken })).status).toBe(401);
  });

  it('is blocked while sessions are still to come', async () => {
    const { hashPassword } = await import('../lib/password');
    await db.collection('users').updateOne({ _id: 'client_layla' as never }, { $set: { password: await hashPassword(PW) } });
    const r = await call('DELETE', '/me', { token: await tokenFor('client_layla'), body: { password: PW } });
    expect(r.body.error).toMatch(/upcoming session/);
  });
});

describe('app screens helpers', () => {
  it('edits a mood, clears Mirror, lists contacts and receipts, opens a seller’s own product', async () => {
    const token = await tokenFor('client_omar');
    const mood = await call('POST', '/me/moods', { token, body: { mood: 'sad' } });
    expect((await call('PATCH', `/me/moods/${mood.body.id}`, { token, body: { mood: 'good' } })).body.mood).toBe('good');
    await call('POST', '/me/mirror', { token, body: { text: 'hello' } });
    expect((await call('DELETE', '/me/mirror', { token })).body.deleted).toBe(2);
    const contacts = await call('GET', '/me/contacts', { token });
    expect(contacts.body.items.map((c: { id: string }) => c.id)).toContain('pro_nour');
    expect(contacts.body.items[0].email).toBeUndefined();
    const receipts = await call('GET', '/me/receipts', { token });
    expect(receipts.body.items.length).toBeGreaterThan(0);
    expect(receipts.body.items[0]).toMatchObject({ kind: expect.any(String), billedTo: expect.any(String), pay: { status: expect.any(String) } });
    const one = await call('GET', `/me/receipts/${receipts.body.items[0].id}`, { token });
    expect(one.body.id).toBe(receipts.body.items[0].id);
    const pro = await tokenFor('pro_nour');
    expect((await call('GET', `/me/receipts/${receipts.body.items[0].id}`, { token: pro })).status).toBe(404);
    expect((await call('GET', '/me/receipts', { token: pro })).status).toBe(200);
    expect((await call('GET', '/pro/products/prod_4', { token: pro })).body).toMatchObject({ reviewStatus: 'pending', sold: 0 });
    expect((await call('GET', '/pro/products/prod_1', { token: pro })).status).toBe(404);
  });

  it('exports my data and signs out my other devices', async () => {
    const token = await tokenFor('client_hadi');
    const other = await tokenFor('client_hadi');
    const data = await call('GET', '/me/export', { token });
    expect(data.body.profile.id).toBe('client_hadi');
    expect(data.body.profile.password).toBeUndefined();
    expect(Array.isArray(data.body.appointments)).toBe(true);
    expect((await call('POST', '/auth/sign-out-others', { token })).body.signedOut).toBeGreaterThan(0);
    expect((await call('GET', '/me', { token: other })).status).toBe(401);
    expect((await call('GET', '/me', { token })).status).toBe(200);
  });

  it('answers CORS preflight for the app’s web build', async () => {
    const res = await dispatch(new Request('http://test.local/api/v1/me', { method: 'OPTIONS', headers: { origin: 'http://localhost:8081' } }));
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:8081');
    expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
  });
});

describe('demo mode', () => {
  it('switches the API to a separate demo database and back', async () => {
    expect(await isDemoMode()).toBe(false);
    await db.collection('users').insertOne({ _id: 'live_only' as never, role: 'client', name: 'Live', email: 'live@example.com' });

    await setDemoMode(true, 'Test');
    const demo = await getDb();
    expect(demo.databaseName).toBe(DEMO_DB_NAME);
    expect(await demo.collection('users').findOne({ _id: 'live_only' as never })).toBeNull(); // live data stays apart
    expect(await demo.collection('users').countDocuments({ email: 'bella@demo.com' })).toBe(1); // filled with demo data
    expect((await getLiveDb()).databaseName).toBe('api'); // admin sign-in still uses the live data
    const signIn = await call('POST', '/auth/sign-in', { body: { email: 'bella@demo.com', password: 'demo123' } });
    expect(signIn.status).toBe(200);

    // Demo emails are never sent, and codes are the dev code, even with email configured.
    vi.stubEnv('RESEND_API_KEY', 're_test');
    expect(isDemoDb(demo) && usesDevCodes(demo)).toBe(true);
    expect(usesDevCodes(db)).toBe(false);
    expect((await sendEmail(demo, { to: 'bella@demo.com', subject: 'Hi', text: 'Hi', html: 'Hi', tag: 'test' })).status).toBe('logged');
    vi.unstubAllEnvs();

    await setDemoMode(false, 'Test');
    expect((await getDb()).databaseName).toBe('api');
    await db.collection('users').deleteOne({ _id: 'live_only' as never });
  });
});

describe('contract', () => {
  it('every route has been called by a test', () => {
    const toRegex = (p: string) => new RegExp(`^${p.replace(/:[^/]+/g, '[^/]+')}$`);
    const missing = routeTable().filter((r) => ![...hit].some((h) => {
      const [m, path] = h.split(' ');
      return m === r.method && toRegex(r.path).test(path);
    }));
    expect(missing.map((r) => `${r.method} ${r.path}`)).toEqual([]);
  });
});
