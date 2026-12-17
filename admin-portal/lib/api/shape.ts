// What each kind of caller is allowed to see, and paging. Nothing returns a whole collection:
// lists are scoped to the caller and capped (limit ≤ 50, cursor = `before` createdAt).
import type { Db } from 'mongodb';
import type { StoredDoc } from '../db/mapping';
import { todayKey } from '../services/common';
import { ApiError } from './http';

export function toApi(d: Record<string, unknown>): Record<string, unknown> & { id: string };
export function toApi(d: Record<string, unknown> | null): (Record<string, unknown> & { id: string }) | null;
export function toApi(d: Record<string, unknown> | null) {
  if (!d) return null;
  const { _id, ...rest } = d;
  return { id: String(_id), ...rest };
}

export function paging(url: URL, max = 50) {
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 20, 1), max);
  const before = url.searchParams.get('before') ?? undefined;
  return { limit, before };
}

// Newest-first page by createdAt. Returns { items, next } where next is the cursor for the following page.
type ApiDoc = Record<string, unknown> & { id: string };

export async function pageOf<T = ApiDoc>(db: Db, collection: string, filter: Record<string, unknown>, url: URL, project?: (d: StoredDoc) => T) {
  const { limit, before } = paging(url);
  const q = before ? { ...filter, createdAt: { $lt: before } } : filter;
  const rows = await db.collection<StoredDoc>(collection).find(q as never).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).toArray();
  const more = rows.length > limit;
  const items = rows.slice(0, limit);
  return { items: items.map((d) => (project ? project(d) : (toApi(d) as T))), next: more ? String(items[items.length - 1].createdAt) : null };
}

// A therapist as clients see them: no email, approval details, payout or commission data.
const PRO_PUBLIC = [
  'name', 'proType', 'title', 'about', 'specialties', 'services', 'ageGroups', 'modalities', 'gender', 'location', 'languages',
  'sessionTypes', 'price', 'sessionLength', 'cancellationHours', 'rating', 'reviews', 'verified', 'timeZone', 'availability', 'blockedDates',
] as const;
export const publicPro = (p: StoredDoc) => ({ id: p._id, ...Object.fromEntries(PRO_PUBLIC.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])) });

// Listed and bookable: approved, not suspended.
export const BOOKABLE = { role: 'pro', verified: true, verificationStatus: 'approved', suspended: { $ne: true } } as const;

export async function requireBookablePro(db: Db, id: string) {
  const pro = await db.collection<StoredDoc>('users').findOne({ _id: id, ...BOOKABLE } as never);
  if (!pro) throw new ApiError(404, 'This therapist isn’t available.');
  return pro;
}

// A person as the other side of a conversation or session sees them.
export const contact = (u: StoredDoc | null) => (u ? { id: u._id, name: u.name, role: u.role, ...(u.role === 'pro' ? { title: u.title, cancellationHours: u.cancellationHours ?? 24 } : {}) } : null);

// Free slots for a therapist on a date (weekly availability minus blocked days, booked slots and the past).
export async function freeSlots(db: Db, pro: StoredDoc, date: string, now = new Date()) {
  const weekday = new Date(`${date}T12:00:00`).getDay();
  const base = ((pro.availability as Record<string, string[]> | undefined)?.[weekday] ?? []);
  if (((pro.blockedDates as string[] | undefined) ?? []).includes(date)) return [];
  const taken = new Set((await db.collection('appointments').find({ proId: pro._id, date, status: { $ne: 'cancelled' } } as never, { projection: { time: 1 } }).toArray()).map((a) => a.time));
  const today = todayKey(now);
  const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return base.filter((t) => !taken.has(t) && (date > today || (date === today && t > nowHm)));
}
