import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditCollection } from '../lib/audit';
import { ensureIndexes } from '../lib/db/indexes';
import { repository } from '../lib/db/repository';
import { seedDatabase } from '../lib/db/seed';
import { verifyPassword } from '../lib/password';
import { deleteAccount, setSuspended } from '../lib/services/accounts';
import { ServiceError, todayKey } from '../lib/services/common';
import { addMember, addProvider, removeMember, setMemberActive, updateOrganization } from '../lib/services/organizations';
import { issueSetupCode, redeemSetupCode } from '../lib/services/setup-codes';
import { approveTherapist, createTherapist, rejectTherapist } from '../lib/services/therapists';

let server: MongoMemoryServer;
let client: MongoClient;
let db: Db;
const admin = { id: 'admin_1', name: 'Platform Admin' };

const PROFILE = {
  name: 'Dr. Test Therapist', email: 'new.therapist@example.com', proType: 'psychologist', title: 'Clinical Psychologist',
  license: 'PSY-1', gender: 'female', location: 'Beirut', about: 'About me', languages: ['English'], specialties: ['Grief & loss'],
  services: ['Individual therapy'], ageGroups: ['adults'], modalities: ['CBT'], sessionTypes: ['online'], price: 50,
  sessionLength: 45, cancellationHours: 24, availability: { 0: [], 1: ['10:00'], 2: [], 3: [], 4: [], 5: [], 6: [] },
};

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  db = client.db('people-test');
  await ensureIndexes(db);
});

beforeEach(async () => {
  await seedDatabase(db);
  await auditCollection(db).deleteMany({});
  await db.collection('setupTokens').deleteMany({});
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

const users = () => repository(db, 'users');

describe('therapists', () => {
  it('an admin-added therapist is approved, has no password, and gets a setup code', async () => {
    const { user, setup } = await createTherapist(db, admin, PROFILE);
    expect(user).toMatchObject({ role: 'pro', verified: true, verificationStatus: 'approved', password: null, emailVerified: false });
    expect(setup.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(await auditCollection(db).countDocuments({ event: 'therapist.created', recordId: user.id })).toBe(1);
  });

  it('rejects an invalid profile with field errors', async () => {
    const err = await createTherapist(db, admin, { ...PROFILE, email: 'nope', price: -5 }).catch((e) => e);
    expect(err).toBeInstanceOf(ServiceError);
    expect(Object.keys(err.fields)).toEqual(expect.arrayContaining(['email', 'price']));
  });

  it('approves a pending therapist and notifies them', async () => {
    await users().update('pro_nour', { verified: false, verificationStatus: 'pending' });
    const pro = await approveTherapist(db, admin, 'pro_nour');
    expect(pro).toMatchObject({ verified: true, verificationStatus: 'approved', verifiedBy: 'admin_1' });
    expect(await db.collection('notifications').countDocuments({ userId: 'pro_nour', type: 'verification' })).toBe(1);
  });

  it('requires a reason to reject, and revoking hides an approved therapist', async () => {
    await expect(rejectTherapist(db, admin, 'pro_nour', '  ')).rejects.toThrow(/reason/);
    const pro = await rejectTherapist(db, admin, 'pro_nour', 'License expired');
    expect(pro).toMatchObject({ verified: false, verificationStatus: 'rejected', verificationNote: 'License expired' });
    expect(await auditCollection(db).countDocuments({ event: 'therapist.approval_revoked' })).toBe(1);
  });
});

describe('setup codes', () => {
  it('lets the user set a password once, and verifies their email', async () => {
    const { user, setup } = await createTherapist(db, admin, PROFILE);
    const result = await redeemSetupCode(db, ' NEW.therapist@example.com ', setup.code.toLowerCase(), 'a-good-password');
    expect(result).toEqual({ id: user.id, role: 'pro' });
    const saved = await db.collection('users').findOne({ _id: user.id as never });
    expect(saved?.emailVerified).toBe(true);
    expect(await verifyPassword(saved?.password, 'a-good-password')).toBe(true);
    await expect(redeemSetupCode(db, PROFILE.email, setup.code, 'another-password')).rejects.toThrow(/not valid/);
  });

  it('a new code replaces the old one', async () => {
    const first = await issueSetupCode(db, admin, 'client_bella');
    const second = await issueSetupCode(db, admin, 'client_bella');
    await expect(redeemSetupCode(db, 'bella@demo.com', first.code, 'password-123')).rejects.toThrow(/not valid/);
    await expect(redeemSetupCode(db, 'bella@demo.com', second.code, 'password-123')).resolves.toMatchObject({ id: 'client_bella' });
  });

  it('locks after repeated wrong codes and never issues codes for admins', async () => {
    for (let i = 0; i < 5; i++) await redeemSetupCode(db, 'bella@demo.com', 'AAAA-AAAA', 'password-123').catch(() => {});
    await expect(redeemSetupCode(db, 'bella@demo.com', 'AAAA-AAAA', 'password-123')).rejects.toThrow(/Too many/);
    await expect(issueSetupCode(db, admin, 'admin_1')).rejects.toThrow(/Admin/);
  });
});

describe('accounts', () => {
  it('suspends and restores, but never the acting admin', async () => {
    expect(await setSuspended(db, admin, 'client_omar', true)).toMatchObject({ suspended: true });
    expect(await setSuspended(db, admin, 'client_omar', false)).toMatchObject({ suspended: false });
    await expect(setSuspended(db, admin, 'admin_1', true)).rejects.toThrow(/your own/);
  });

  it('blocks deleting an account with upcoming sessions', async () => {
    await repository(db, 'appointments').create({
      proId: 'pro_sarah', clientId: 'client_omar', date: '2099-01-05', time: '10:00', mode: 'online', status: 'booked', price: 60, type: 'Individual Therapy',
    });
    await expect(deleteAccount(db, admin, 'client_omar')).rejects.toThrow(/upcoming session/);
  });

  it('deletes a client with their data, unlinks their org membership and recomputes ratings', async () => {
    const reviewOf = await db.collection('reviews').findOne({ clientId: 'client_sara' });
    await db.collection('appointments').deleteMany({ clientId: 'client_sara', date: { $gte: todayKey() } });
    await deleteAccount(db, admin, 'client_sara');
    expect(await users().get('client_sara')).toBeNull();
    for (const [name, field] of [['appointments', 'clientId'], ['reviews', 'clientId'], ['notes', 'clientId'], ['orders', 'buyerId'], ['messages', 'fromId']] as const) {
      expect(await db.collection(name).countDocuments({ [field]: 'client_sara' })).toBe(0);
    }
    const pro = await users().get(String(reviewOf?.proId));
    const remaining = await db.collection('reviews').countDocuments({ proId: reviewOf?.proId });
    expect(pro && 'reviews' in pro && pro.reviews).toBe(remaining);
    expect(await auditCollection(db).countDocuments({ event: 'account.deleted', recordId: 'client_sara' })).toBe(1);
  });

  it('deleting a therapist removes them from organization networks', async () => {
    await db.collection('appointments').deleteMany({ proId: 'pro_nour', date: { $gte: todayKey() } });
    await addProvider(db, admin, 'org_acme', 'pro_nour').catch(() => {}); // may already be in the network
    await deleteAccount(db, admin, 'pro_nour');
    const org = await users().get('org_acme');
    expect(org && 'proIds' in org && org.proIds).not.toContain('pro_nour');
    expect(await db.collection('products').countDocuments({ sellerId: 'pro_nour' })).toBe(0);
  });
});

describe('organizations', () => {
  it('only approved therapists can join a network', async () => {
    await users().update('pro_layla', { verified: false, verificationStatus: 'pending' });
    await expect(addProvider(db, admin, 'org_acme', 'pro_layla')).rejects.toThrow(/approved/);
  });

  it('links an existing client when invited, and unlinks on deactivate / remove', async () => {
    await db.collection('orgMembers').updateMany({ orgId: 'org_acme' }, { $set: { status: 'inactive' } });
    const member = await addMember(db, admin, 'org_acme', { name: 'Omar', email: 'CLIENT_OMAR@demo.com', department: 'Sales' });
    expect(member).toMatchObject({ status: 'active', userId: 'client_omar', email: 'client_omar@demo.com' });
    expect(await users().get('client_omar')).toMatchObject({ orgId: 'org_acme' });

    await setMemberActive(db, admin, member.id, false);
    expect((await users().get('client_omar')) as Record<string, unknown>).not.toHaveProperty('orgId');
    await setMemberActive(db, admin, member.id, true);
    expect(await users().get('client_omar')).toMatchObject({ orgId: 'org_acme' });

    await removeMember(db, admin, member.id);
    expect(await repository(db, 'orgMembers').get(member.id)).toBeNull();
    expect((await users().get('client_omar')) as Record<string, unknown>).not.toHaveProperty('orgId');
  });

  it('invites someone without an account as "invited"', async () => {
    await db.collection('orgMembers').updateMany({ orgId: 'org_acme' }, { $set: { status: 'inactive' } });
    expect(await addMember(db, admin, 'org_acme', { name: 'New Hire', email: 'new.hire@acme.demo' })).toMatchObject({ status: 'invited', department: 'Other' });
    await expect(addMember(db, admin, 'org_acme', { name: 'Again', email: 'new.hire@acme.demo' })).rejects.toThrow(/already on the member list/);
  });

  it('enforces seats', async () => {
    const used = await db.collection('orgMembers').countDocuments({ orgId: 'org_acme', status: { $ne: 'inactive' } });
    await expect(updateOrganization(db, admin, 'org_acme', { seats: used - 1 })).rejects.toThrow(/in use/);
    await updateOrganization(db, admin, 'org_acme', { seats: used });
    await expect(addMember(db, admin, 'org_acme', { name: 'X', email: 'x@example.com' })).rejects.toThrow(/seats/);
  });
});

describe('people forms', () => {
  const fd = (entries: [string, string][]) => {
    const f = new FormData();
    for (const [k, v] of entries) f.append(k, v);
    return f;
  };

  it('parses a therapist form, including availability and multi-selects', async () => {
    const { parseTherapistForm } = await import('../lib/people/forms');
    const { values, errors } = parseTherapistForm(fd([
      ['name', ' Dr. A '], ['email', 'a@example.com'], ['proType', 'psychologist'], ['title', 'Psychologist'],
      ['languages', 'English'], ['languages', 'Arabic'], ['sessionTypes', 'online'], ['price', '60'], ['sessionLength', '45'],
      ['cancellationHours', '24'], ['avail_1', '10:00, 09:00 10:00'], ['gender', ''],
    ]));
    expect(errors).toEqual({});
    expect(values).toMatchObject({ name: 'Dr. A', languages: ['English', 'Arabic'], price: 60, gender: null, availability: { 0: [], 1: ['09:00', '10:00'] } });
    const created = await createTherapist(db, admin, values);
    expect((created.user as Record<string, unknown>).availability).toMatchObject({ 1: ['09:00', '10:00'] });
  });

  it('reports missing and malformed fields', async () => {
    const { parseTherapistForm } = await import('../lib/people/forms');
    const { errors } = parseTherapistForm(fd([['avail_2', '9am'], ['price', 'abc']]));
    expect(errors).toMatchObject({ name: 'Required', email: 'Required', title: 'Required', languages: 'Pick at least one', price: 'Enter a number', avail_2: expect.stringContaining('9am') });
  });
});
