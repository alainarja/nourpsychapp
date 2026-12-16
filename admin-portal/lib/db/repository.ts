// Generic, validated data access for every collection.
// All writes go through the collection's zod schema, so nothing malformed reaches MongoDB.
// Domain rules (booking clashes, refunds, notifications …) live in lib/services, built on top of this.
import { randomBytes } from 'node:crypto';
import type { Db, Filter, Sort } from 'mongodb';
import { z } from 'zod';
import { schemas, type CollectionName, type Doc } from '../schemas';
import { fromMongo, toMongo, type StoredDoc } from './mapping';

// Same id format as the app's uid(): time-ordered base36 + random suffix.
export const newId = () => `${Date.now().toString(36)}${randomBytes(4).toString('hex').slice(0, 6)}`;

export class ValidationError extends Error {
  constructor(public issues: z.core.$ZodIssue[]) {
    super(issues.map((i) => `${i.path.join('.') || '(record)'}: ${i.message}`).join('; '));
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(collection: string, id: string) {
    super(`${collection}/${id} not found`);
    this.name = 'NotFoundError';
  }
}

function validate<C extends CollectionName>(name: C, record: unknown): Doc<C> {
  const parsed = schemas[name].safeParse(record);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  return parsed.data as Doc<C>;
}

export type ListOptions = {
  filter?: Record<string, unknown>; // MongoDB filter on stored fields (use `id`, it is mapped to `_id`)
  sort?: Record<string, 1 | -1>;
  page?: number; // 1-based
  pageSize?: number; // max 200
};

export function repository<C extends CollectionName>(db: Db, name: C) {
  const col = db.collection<StoredDoc>(name);
  const byId = (id: string): Filter<StoredDoc> => ({ _id: id });
  const mapFilter = (filter: Record<string, unknown> = {}): Filter<StoredDoc> => {
    const { id, ...rest } = filter;
    return (id === undefined ? rest : { _id: id, ...rest }) as Filter<StoredDoc>;
  };

  return {
    async list({ filter, sort = { createdAt: -1 }, page = 1, pageSize = 50 }: ListOptions = {}) {
      const size = Math.min(Math.max(1, pageSize), 200);
      const skip = (Math.max(1, page) - 1) * size;
      const query = mapFilter(filter);
      const [rows, total] = await Promise.all([
        col.find(query).sort(sort as Sort).skip(skip).limit(size).toArray(),
        col.countDocuments(query),
      ]);
      return { items: rows.map((r) => fromMongo<Doc<C>>(r)!), total, page: Math.max(1, page), pageSize: size };
    },

    async get(id: string) {
      return fromMongo<Doc<C>>(await col.findOne(byId(id)));
    },

    async count(filter?: Record<string, unknown>) {
      return col.countDocuments(mapFilter(filter));
    },

    async create(input: Record<string, unknown>) {
      const record = validate(name, { id: newId(), createdAt: new Date().toISOString(), ...input });
      await col.insertOne(toMongo(record as Record<string, unknown>));
      return record;
    },

    // Merges the patch into the stored record and validates the full result before saving.
    // A field set to `undefined` in the patch is removed.
    async update(id: string, patch: Record<string, unknown>) {
      const current = await this.get(id);
      if (!current) throw new NotFoundError(name, id);
      const merged: Record<string, unknown> = { ...current, ...patch, id, createdAt: current.createdAt, updatedAt: new Date().toISOString() };
      for (const [k, v] of Object.entries(merged)) if (v === undefined) delete merged[k];
      const record = validate(name, merged);
      await col.replaceOne(byId(id), toMongo(record as Record<string, unknown>));
      return record;
    },

    async remove(id: string) {
      const { deletedCount } = await col.deleteOne(byId(id));
      if (!deletedCount) throw new NotFoundError(name, id);
    },
  };
}
