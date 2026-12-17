// Audit log: one entry per admin write and per sign-in event. Never edited or deleted from the portal.
import type { Db, Filter } from 'mongodb';
import { newId } from './db/repository';

export type AuditAction = 'create' | 'update' | 'delete' | 'sign_in' | 'sign_in_failed' | 'sign_out' | 'setup_code_failed' | 'app_sign_in_failed';

export type AuditEntry = {
  id: string;
  at: string;
  action: AuditAction;
  event?: string; // what happened in domain terms, e.g. "therapist.approved" (action stays the CRUD verb)
  actorId: string | null;
  actorName: string | null;
  collection?: string;
  recordId?: string;
  summary?: string; // short human label, e.g. the record's name
  changes?: Record<string, { from: unknown; to: unknown }>;
  meta?: Record<string, unknown>;
};

type StoredAudit = Omit<AuditEntry, 'id'> & { _id: string };

const SECRET_KEY = /password|token|secret|code/i;
const IGNORED = new Set(['updatedAt']);
const REDACTED = '[redacted]';

export const redact = (key: string, value: unknown) => (SECRET_KEY.test(key) && value != null ? REDACTED : value);

// Field-level diff between two versions of a record (null = record didn't exist).
export function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of keys) {
    if (IGNORED.has(key)) continue;
    const from = before?.[key];
    const to = after?.[key];
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    changes[key] = { from: redact(key, from ?? null), to: redact(key, to ?? null) };
  }
  return changes;
}

export const auditCollection = (db: Db) => db.collection<StoredAudit>('auditLog');

export async function recordAudit(db: Db, entry: Omit<AuditEntry, 'id' | 'at'>) {
  const doc: StoredAudit = { _id: newId(), at: new Date().toISOString(), ...entry };
  await auditCollection(db).insertOne(doc);
}

export type AuditQuery = { action?: AuditAction; collection?: string; recordId?: string; actorId?: string; page?: number; pageSize?: number };

export async function listAudit(db: Db, { page = 1, pageSize = 50, ...filters }: AuditQuery = {}) {
  const query: Filter<StoredAudit> = {};
  for (const [k, v] of Object.entries(filters)) if (v) (query as Record<string, unknown>)[k] = v;
  const size = Math.min(Math.max(1, pageSize), 200);
  const current = Math.max(1, page);
  const [rows, total] = await Promise.all([
    auditCollection(db).find(query).sort({ at: -1 }).skip((current - 1) * size).limit(size).toArray(),
    auditCollection(db).countDocuments(query),
  ]);
  return { items: rows.map(({ _id, ...rest }) => ({ id: _id, ...rest }) as AuditEntry), total, page: current, pageSize: size };
}
