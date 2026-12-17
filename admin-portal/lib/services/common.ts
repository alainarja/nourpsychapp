// Shared helpers for domain services. Services take the Db and the acting user explicitly,
// so the admin portal (Phase 2) and the mobile API (Phase 5) can both call them.
import { MongoServerError, type Db } from 'mongodb';
import { diff, recordAudit } from '../audit';
import { repository, ValidationError } from '../db/repository';
import type { CollectionName, Doc } from '../schemas';

export type Actor = { id: string; name: string };

// An expected failure with a message for the user, optionally per form field.
export class ServiceError extends Error {
  constructor(message: string, public fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ServiceError';
  }
}

// Repository / MongoDB errors -> ServiceError with field messages.
export function asServiceError(err: unknown): never {
  if (err instanceof ValidationError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = String(issue.path[0] ?? '_form');
      const empty = (issue.code === 'too_small' && Number(issue.minimum) === 1) || issue.message.includes('received undefined');
      fields[key] ??= empty ? 'Required' : issue.message;
    }
    throw new ServiceError('Please fix the highlighted fields.', fields);
  }
  if (err instanceof MongoServerError && err.code === 11000) {
    const key = Object.keys(err.keyPattern ?? {})[0] ?? '_form';
    const message = key === 'email' ? 'Another account already uses this email.' : 'This conflicts with an existing record.';
    throw new ServiceError(message, { [key]: message });
  }
  throw err;
}

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function getUser(db: Db, id: string) {
  return repository(db, 'users').get(id);
}

// Update + audit entry (only when something actually changed).
export async function auditedUpdate<C extends CollectionName>(
  db: Db, actor: Actor, collection: C, id: string, patch: Record<string, unknown>, event?: string, summaryField = 'name',
) {
  const repo = repository(db, collection);
  const before = await repo.get(id);
  if (!before) throw new ServiceError('This record no longer exists.');
  const after = await repo.update(id, patch).catch(asServiceError);
  const changes = diff(before as Record<string, unknown>, after as Record<string, unknown>);
  if (Object.keys(changes).length || event) {
    await recordAudit(db, {
      action: 'update', event, actorId: actor.id, actorName: actor.name, collection, recordId: id,
      summary: String((after as Record<string, unknown>)[summaryField] ?? id).slice(0, 80), changes,
    });
  }
  return after as Doc<C>;
}

export async function auditedCreate<C extends CollectionName>(
  db: Db, actor: Actor, collection: C, values: Record<string, unknown>, event?: string, summaryField = 'name',
) {
  const created = await repository(db, collection).create(values).catch(asServiceError);
  await recordAudit(db, {
    action: 'create', event, actorId: actor.id, actorName: actor.name, collection, recordId: created.id,
    summary: String((created as Record<string, unknown>)[summaryField] ?? created.id).slice(0, 80),
    changes: diff(null, created as Record<string, unknown>),
  });
  return created as Doc<C>;
}

// Which notification preference (Settings → Notifications in the app) turns off each type.
// Cancellations, verification and system notices always go through.
const PREF_FOR: Partial<Record<Doc<'notifications'>['type'], string>> = {
  booking: 'bookings', reminder: 'reminders', message: 'messages', order: 'orders', workshop: 'workshops', review: 'bookings',
};

export async function wantsNotification(db: Db, userId: string, type: Doc<'notifications'>['type']) {
  const pref = PREF_FOR[type];
  if (!pref) return true;
  const user = await db.collection('users').findOne({ _id: userId as never }, { projection: { notificationPrefs: 1 } });
  return (user?.notificationPrefs as Record<string, unknown> | undefined)?.[pref] !== false;
}

// In-app notification (what the app's notifyUser() does today). Skipped when the person turned that kind off.
export async function notify(db: Db, userId: string, n: { title: string; body?: string; type?: Doc<'notifications'>['type']; link?: string | null }) {
  if (!(await wantsNotification(db, userId, n.type ?? 'system'))) return null;
  return repository(db, 'notifications').create({ userId, title: n.title, body: n.body ?? '', type: n.type ?? 'system', link: n.link ?? null, read: false });
}
