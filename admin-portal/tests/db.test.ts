import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureIndexes } from '../lib/db/indexes';
import { NotFoundError, repository, ValidationError } from '../lib/db/repository';
import { loadSeedData, resolveTokens, seedDatabase } from '../lib/db/seed';
import { verifyPassword } from '../lib/password';

let server: MongoMemoryServer;
let client: MongoClient;
let db: Db;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  db = client.db('test');
  await ensureIndexes(db);
  await seedDatabase(db);
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

describe('seed tokens', () => {
  const today = new Date(2026, 5, 15, 12, 0); // 15 June 2026, local time

  it('resolves day and iso tokens relative to today', async () => {
    expect(await resolveTokens('@day:-3', today)).toBe('2026-06-12');
    expect(await resolveTokens('@iso:1:10:30', today)).toBe(new Date(2026, 5, 16, 10, 30).toISOString());
    expect(await resolveTokens({ a: ['@day:0', 5, 'plain'] }, today)).toEqual({ a: ['2026-06-15', 5, 'plain'] });
  });

  it('hashes passwords with argon2', async () => {
    const hash = (await resolveTokens('@hash:demo123')) as string;
    expect(hash.startsWith('$argon2')).toBe(true);
    expect(await verifyPassword(hash, 'demo123')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
});

describe('seed data', () => {
  it('every record in the app seed files passes its schema', async () => {
    const data = await loadSeedData();
    expect(data.users?.length).toBeGreaterThan(0);
  });

  it('loads the demo accounts into MongoDB with id stored as _id', async () => {
    const bella = await db.collection('users').findOne({ email: 'bella@demo.com' });
    expect(bella?._id).toBe('client_bella');
    expect(bella?.role).toBe('client');
  });
});

describe('indexes', () => {
  it('rejects a duplicate user email', async () => {
    const users = repository(db, 'users');
    await expect(
      users.create({ role: 'admin', name: 'Dup', email: 'admin@demo.com', password: null, emailVerified: true, consentedAt: null }),
    ).rejects.toThrow(/duplicate key/);
  });

  it('rejects a double booking but allows rebooking a cancelled slot', async () => {
    const appts = repository(db, 'appointments');
    const slot = { proId: 'pro_nour', clientId: 'client_bella', date: '2030-01-07', time: '10:00', mode: 'online', price: 60, type: 'Individual Therapy' };
    const first = await appts.create({ ...slot, status: 'booked' });
    await expect(appts.create({ ...slot, status: 'booked' })).rejects.toThrow(/duplicate key/);
    await appts.update(first.id, { status: 'cancelled' });
    await expect(appts.create({ ...slot, status: 'booked' })).resolves.toMatchObject({ status: 'booked' });
  });
});

describe('repository', () => {
  it('creates, reads, updates and removes a record', async () => {
    const goals = repository(db, 'goals');
    const created = await goals.create({ userId: 'client_bella', title: 'Walk daily', done: false });
    expect(created.id).toBeTruthy();
    expect(await goals.get(created.id)).toMatchObject({ title: 'Walk daily', done: false });

    const updated = await goals.update(created.id, { done: true });
    expect(updated).toMatchObject({ done: true, createdAt: created.createdAt });
    expect(updated.updatedAt).toBeTruthy();

    await goals.remove(created.id);
    expect(await goals.get(created.id)).toBeNull();
    await expect(goals.remove(created.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects invalid and unknown fields', async () => {
    const moods = repository(db, 'moods');
    await expect(moods.create({ userId: 'client_bella', mood: 'ecstatic', note: '' })).rejects.toBeInstanceOf(ValidationError);
    await expect(moods.create({ userId: 'client_bella', mood: 'good', note: '', extra: 1 })).rejects.toBeInstanceOf(ValidationError);
  });

  it('validates the merged record on update', async () => {
    const users = repository(db, 'users');
    await expect(users.update('pro_nour', { verificationStatus: 'maybe' })).rejects.toBeInstanceOf(ValidationError);
    await expect(users.update('pro_nour', { price: 75 })).resolves.toMatchObject({ price: 75 });
  });

  it('lists with filter, sort and pagination', async () => {
    const users = repository(db, 'users');
    const pros = await users.list({ filter: { role: 'pro' }, sort: { name: 1 }, pageSize: 2 });
    expect(pros.items).toHaveLength(2);
    expect(pros.total).toBeGreaterThan(2);
    expect(pros.items.every((u) => u.role === 'pro')).toBe(true);
    expect((await users.list({ filter: { id: 'admin_1' } })).items[0]?.email).toBe('admin@demo.com');
  });
});
