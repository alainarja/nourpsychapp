// Organization (employer) area. An organization manages its member list and sees usage as totals only:
// never who booked, when, or with whom. Breakdowns with fewer than 5 people are hidden.
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { StoredDoc } from '../../db/mapping';
import { addMember, removeMember, setMemberActive } from '../../services/organizations';
import { actorOf, notFound, parse, type ApiUser } from '../http';
import { api } from '../router';
import { BOOKABLE, publicPro } from '../shape';

export const MIN_GROUP = 5;
const members = (db: Db) => db.collection<StoredDoc>('orgMembers');

async function myMember(db: Db, org: ApiUser, id: string) {
  const m = await members(db).findOne({ _id: id, orgId: org._id });
  if (!m) throw notFound('Member not found.');
  return m;
}

api.user('GET', '/org/dashboard', async ({ db, user }) => {
  const rows = await members(db).find({ orgId: user._id }, { projection: { status: 1, department: 1, sessionsUsed: 1, userId: 1 } }).toArray();
  const count = (s: string) => rows.filter((m) => m.status === s).length;
  const used = rows.reduce((s, m) => s + Number(m.sessionsUsed ?? 0), 0);
  const allowance = Number(user.sessionsPerMember) * count('active');
  const byDept: Record<string, { members: number; sessionsUsed: number }> = {};
  for (const m of rows.filter((r) => r.status === 'active')) {
    const d = (byDept[String(m.department)] ??= { members: 0, sessionsUsed: 0 });
    d.members++;
    d.sessionsUsed += Number(m.sessionsUsed ?? 0);
  }
  const engaged = rows.filter((m) => Number(m.sessionsUsed ?? 0) > 0).length;
  return {
    plan: user.plan, seats: user.seats, sessionsPerMember: user.sessionsPerMember,
    members: { active: count('active'), invited: count('invited'), inactive: count('inactive') },
    sessions: { used: used, allowance, utilization: allowance ? Math.round((used / allowance) * 100) : 0 },
    // How many members used at least one session, shown only when the group is large enough to stay anonymous.
    engagedMembers: count('active') >= MIN_GROUP ? engaged : null,
    departments: Object.entries(byDept).map(([name, d]) => (d.members >= MIN_GROUP ? { name, ...d } : { name, members: d.members, sessionsUsed: null })),
    providers: ((user.proIds as string[] | undefined) ?? []).length,
  };
}, ['org']);

// The member list (the organization's own HR data). Per-person usage is not included.
api.user('GET', '/org/members', async ({ db, user, url }) => {
  const status = url.searchParams.get('status');
  const rows = await members(db).find({ orgId: user._id, ...(status ? { status } : {}) }).sort({ name: 1 }).limit(1000).toArray();
  return { items: rows.map((m) => ({ id: m._id, name: m.name, email: m.email, department: m.department, status: m.status, lastInvitedAt: m.lastInvitedAt })) };
}, ['org']);

api.user('POST', '/org/members', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ name: z.string().trim().min(1, 'Required').max(120), email: z.email('Enter a valid email'), department: z.string().max(80).optional() }));
  const m = await addMember(db, actorOf(user), user._id, body);
  return Response.json({ id: m.id, name: m.name, email: m.email, department: m.department, status: m.status }, { status: 201 });
}, ['org']);

api.user('PUT', '/org/members/:id/active', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ active: z.boolean() }));
  const m = await myMember(db, user, params.id);
  await setMemberActive(db, actorOf(user), m._id, body.active);
  return { ok: true };
}, ['org']);

api.user('DELETE', '/org/members/:id', async ({ db, user, params }) => {
  const m = await myMember(db, user, params.id);
  await removeMember(db, actorOf(user), m._id);
  return { ok: true };
}, ['org']);

// The provider network is chosen by Shift & Thrive with the organization; the app shows it read-only.
api.user('GET', '/org/providers', async ({ db, user }) => {
  const ids = (user.proIds as string[] | undefined) ?? [];
  const pros = await db.collection<StoredDoc>('users').find({ _id: { $in: ids }, ...BOOKABLE } as never).toArray();
  return { items: pros.map(publicPro) };
}, ['org']);
