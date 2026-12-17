// Loads the mobile app's demo data (src/db/seed-data/*.json) into MongoDB.
// Tokens (@day, @iso, @hash) are resolved at load time; passwords get a real argon2 hash.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Db } from 'mongodb';
import { CONTENT_DEFAULTS } from '../content/defaults';
import { DEMO_EXTRAS } from './demo-extras';
import { COLLECTIONS, isCollection, schemas } from '../schemas';
import { hashPassword } from '../password';
import { toMongo, type StoredDoc } from './mapping';

export const SEED_DIR = process.env.SEED_DATA_DIR ?? path.resolve(/* turbopackIgnore: true */ process.cwd(), '..', 'src', 'db', 'seed-data');

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

//   "@day:-3"        -> date key 3 days ago        ('YYYY-MM-DD')
//   "@iso:-2:10:00"  -> ISO timestamp 2 days ago at 10:00 local time
//   "@hash:demo123"  -> argon2 hash of "demo123"
export async function resolveTokens(value: unknown, today = new Date(), hashes = new Map<string, Promise<string>>()): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map((v) => resolveTokens(v, today, hashes)));
  if (value && typeof value === 'object') {
    const entries = await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await resolveTokens(v, today, hashes)] as const));
    return Object.fromEntries(entries);
  }
  if (typeof value !== 'string' || value[0] !== '@') return value;

  const [kind, ...rest] = value.slice(1).split(':');
  if (kind === 'day') return dateKey(addDays(today, Number(rest[0])));
  if (kind === 'iso') {
    const d = addDays(today, Number(rest[0]));
    d.setHours(Number(rest[1] ?? 0), Number(rest[2] ?? 0), 0, 0);
    return d.toISOString();
  }
  if (kind === 'hash') {
    const plain = rest.join(':');
    if (!hashes.has(plain)) hashes.set(plain, hashPassword(plain)); // hash each demo password once
    return hashes.get(plain);
  }
  return value;
}

// Reads every <collection>.json, resolves tokens and validates each record against its schema.
export async function loadSeedData(dir = SEED_DIR, today = new Date()) {
  const files = (await readdir(/* turbopackIgnore: true */ dir)).filter((f) => f.endsWith('.json'));
  const data: Partial<Record<(typeof COLLECTIONS)[number], Record<string, unknown>[]>> = {};
  const problems: string[] = [];

  // App demo data from JSON files, plus the portal's default content (lib/content/defaults.ts)
  // for collections that have no JSON file.
  const sources: [string, () => Promise<unknown>][] = files.map((file) => [
    file.replace(/\.json$/, ''),
    async () => JSON.parse(await readFile(/* turbopackIgnore: true */ path.join(dir, file), 'utf8')),
  ]);
  for (const [name, rows] of Object.entries(CONTENT_DEFAULTS)) {
    if (!sources.some(([n]) => n === name)) sources.push([name, async () => structuredClone(rows)]);
  }
  // Demo-only extras: appended to the app's file for that collection, or used alone.
  for (const [name, rows] of Object.entries(DEMO_EXTRAS)) {
    const i = sources.findIndex(([n]) => n === name);
    if (i === -1) sources.push([name, async () => structuredClone(rows)]);
    else {
      const read = sources[i][1];
      sources[i] = [name, async () => [...((await read()) as unknown[]), ...structuredClone(rows)]];
    }
  }

  for (const [name, read] of sources) {
    if (!isCollection(name)) {
      problems.push(`${name}: no schema registered for collection "${name}"`);
      continue;
    }
    const raw = await read();
    const rows = (await resolveTokens(raw, today)) as Record<string, unknown>[];
    const seededAt = today.toISOString();
    data[name] = rows.map((input) => {
      const row: Record<string, unknown> = { createdAt: seededAt, ...input }; // some seed files omit createdAt
      const parsed = schemas[name].safeParse(row);
      if (!parsed.success) {
        problems.push(`${name}/${row.id}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
        return row;
      }
      return parsed.data as Record<string, unknown>;
    });
  }
  if (problems.length) throw new Error(`Seed data failed validation:\n  ${problems.join('\n  ')}`);
  return data;
}

// Wipes every known collection and loads the demo data.
export async function seedDatabase(db: Db, dir = SEED_DIR) {
  const data = await loadSeedData(dir);
  const counts: Record<string, number> = {};
  for (const name of COLLECTIONS) {
    const col = db.collection<StoredDoc>(name);
    await col.deleteMany({});
    const rows = data[name] ?? [];
    if (rows.length) await col.insertMany(rows.map(toMongo));
    counts[name] = rows.length;
  }
  await db.collection<StoredDoc>('_meta').updateOne({ _id: 'seed' }, { $set: { seededAt: new Date().toISOString() } }, { upsert: true });
  return counts;
}

// Content the app cannot work without (consents, crisis lines, settings …). Inserted into a content
// collection only while it is empty, so a real database gets defaults once and admin edits are kept.
export async function ensureDefaultContent(db: Db) {
  const added: string[] = [];
  for (const [name, rows] of Object.entries(CONTENT_DEFAULTS)) {
    if (!isCollection(name)) continue;
    const col = db.collection<StoredDoc>(name);
    if (await col.estimatedDocumentCount()) continue;
    const now = new Date().toISOString();
    const resolved = (await resolveTokens(structuredClone(rows))) as Record<string, unknown>[];
    const docs = resolved.map((r) => schemas[name].parse({ createdAt: now, ...r }) as Record<string, unknown>);
    await col.insertMany(docs.map(toMongo));
    added.push(name);
  }
  return added;
}
