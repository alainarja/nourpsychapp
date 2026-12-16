import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describeFields, parseForm } from '../lib/admin/fields';
import { COLLECTION_CONFIG } from '../lib/admin/collections';
import { auditCollection, diff } from '../lib/audit';
import { authenticateAdmin, MAX_FAILED_ATTEMPTS } from '../lib/auth/credentials';
import { ensureIndexes } from '../lib/db/indexes';
import { seedDatabase } from '../lib/db/seed';
import { COLLECTIONS } from '../lib/schemas';

let server: MongoMemoryServer;
let client: MongoClient;
let db: Db;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  db = client.db('portal-test');
  await ensureIndexes(db);
  await seedDatabase(db);
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

describe('admin sign-in', () => {
  it('accepts the demo admin and logs the sign-in', async () => {
    const result = await authenticateAdmin(db, ' Admin@Demo.com ', 'demo123');
    expect(result).toMatchObject({ ok: true, admin: { id: 'admin_1', email: 'admin@demo.com' } });
    expect(await auditCollection(db).countDocuments({ action: 'sign_in', actorId: 'admin_1' })).toBe(1);
  });

  it('rejects a wrong password and a non-admin account with the same message', async () => {
    const wrong = await authenticateAdmin(db, 'admin@demo.com', 'nope');
    const client = await authenticateAdmin(db, 'bella@demo.com', 'demo123');
    expect(wrong).toEqual({ ok: false, error: 'Incorrect email or password.' });
    expect(client).toEqual(wrong);
  });

  it('rejects a suspended admin', async () => {
    await db.collection('users').updateOne({ _id: 'admin_1' as never }, { $set: { suspended: true } });
    expect(await authenticateAdmin(db, 'admin@demo.com', 'demo123')).toMatchObject({ ok: false, error: 'This account is suspended.' });
    await db.collection('users').updateOne({ _id: 'admin_1' as never }, { $unset: { suspended: '' } });
  });

  it('locks an email after repeated failures', async () => {
    const email = 'nobody@example.com';
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await authenticateAdmin(db, email, 'x');
    expect(await authenticateAdmin(db, email, 'x')).toMatchObject({ ok: false, error: expect.stringMatching(/Too many failed attempts/) });
  });
});

describe('audit diff', () => {
  it('lists changed fields, skips updatedAt and redacts secrets', () => {
    const changes = diff({ name: 'A', price: 60, password: 'h1', updatedAt: '1' }, { name: 'A', price: 75, password: 'h2', updatedAt: '2' });
    expect(changes).toEqual({ price: { from: 60, to: 75 }, password: { from: '[redacted]', to: '[redacted]' } });
    expect(Object.keys(diff(null, { title: 'x' }))).toEqual(['title']);
  });
});

describe('generated forms', () => {
  it('describes every browsable collection without exposing system fields', () => {
    for (const name of COLLECTIONS) {
      if (COLLECTION_CONFIG[name].restricted || COLLECTION_CONFIG[name].managedAt) continue;
      const fields = describeFields(name, name === 'users' ? 'pro' : undefined);
      expect(fields.length).toBeGreaterThan(0);
      expect(fields.map((f) => f.name)).not.toEqual(expect.arrayContaining(['id', 'password', 'createdAt']));
    }
  });

  it('maps schema types to input kinds', () => {
    const byName = Object.fromEntries(describeFields('users', 'pro').map((f) => [f.name, f]));
    expect(byName.role).toMatchObject({ kind: 'const', constValue: 'pro' });
    expect(byName.verificationStatus).toMatchObject({ kind: 'select', required: true });
    expect(byName.sessionTypes).toMatchObject({ kind: 'multiselect', options: ['online', 'in-person'] });
    expect(byName.specialties.kind).toBe('lines');
    expect(byName.price.kind).toBe('number');
    expect(byName.verified.kind).toBe('boolean');
    expect(byName.about.kind).toBe('textarea');
    expect(byName.availability.kind).toBe('json');
    expect(byName.rating).toMatchObject({ kind: 'number', nullable: true });
    expect(byName.email.kind).toBe('email');
  });

  it('parses a submission into typed values', () => {
    const fields = describeFields('products');
    const form = new FormData();
    form.set('sellerId', 'pro_nour');
    form.set('category', 'workshop');
    form.set('title', '  Sleep better  ');
    form.set('description', 'Two hours');
    form.set('price', '25');
    form.set('seats', '');
    form.set('published', 'true');
    form.set('reviewStatus', 'approved');
    const { values, errors } = parseForm(fields, form);
    expect(errors).toEqual({});
    expect(values).toMatchObject({ sellerId: 'pro_nour', category: 'workshop', title: 'Sleep better', price: 25, published: true });
    expect(values.seats).toBeUndefined();
  });

  it('keeps an unset optional yes/no field unset, and reads a required checkbox', () => {
    const products = describeFields('products');
    expect(products.find((f) => f.name === 'published')?.kind).toBe('tristate');
    const blank = new FormData();
    blank.set('published', '');
    expect(parseForm(products, blank).values.published).toBeUndefined();

    const pro = describeFields('users', 'pro');
    const form = new FormData();
    form.append('verified', 'false');
    form.append('verified', 'true'); // hidden "false" + ticked checkbox
    expect(parseForm(pro, form).values.verified).toBe(true);
  });

  it('reports bad numbers, bad JSON and missing required values', () => {
    const fields = describeFields('users', 'pro');
    const form = new FormData();
    form.set('price', 'abc');
    form.set('availability', '{oops');
    const { errors } = parseForm(fields, form);
    expect(errors.price).toBe('Enter a number');
    expect(errors.availability).toBe('Invalid JSON');
    expect(errors.sessionLength).toBe('Required');
  });
});
