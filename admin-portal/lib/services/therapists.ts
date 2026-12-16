// Therapist onboarding and approval. A therapist is visible to clients and bookable only when
// verified === true (verificationStatus "approved") and not suspended.
import type { Db } from 'mongodb';
import type { StoredDoc } from '../db/mapping';
import type { Doc } from '../schemas';
import { auditedCreate, auditedUpdate, getUser, notify, ServiceError, todayKey, type Actor } from './common';
import { issueSetupCode } from './setup-codes';
import { emails } from '../email/templates';
import { emailUser } from './mail';

// Profile fields an admin can set (everything except account, approval and rating fields).
export const PROFILE_FIELDS = [
  'name', 'email', 'proType', 'title', 'license', 'gender', 'location', 'about', 'languages', 'specialties', 'services',
  'ageGroups', 'modalities', 'sessionTypes', 'price', 'sessionLength', 'cancellationHours', 'availability',
] as const;

export type TherapistProfile = Partial<Record<(typeof PROFILE_FIELDS)[number], unknown>>;

const pick = (input: TherapistProfile) =>
  Object.fromEntries(PROFILE_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

async function requireTherapist(db: Db, id: string) {
  const user = await getUser(db, id);
  if (!user || user.role !== 'pro') throw new ServiceError('Therapist not found.');
  return user as Doc<'users'> & { role: 'pro' };
}

// Admin-added therapist: approved from the start, no password until they redeem the setup code.
export async function createTherapist(db: Db, actor: Actor, input: TherapistProfile) {
  const now = new Date().toISOString();
  const user = await auditedCreate(db, actor, 'users', {
    role: 'pro',
    ...pick(input),
    password: null,
    emailVerified: false,
    consentedAt: null, // they accept terms in the app on first sign-in
    verified: true,
    verificationStatus: 'approved',
    verifiedAt: now,
    verifiedBy: actor.id,
    verificationNote: null,
    rating: null,
    reviews: 0,
  }, 'therapist.created');
  const setup = await issueSetupCode(db, actor, user.id);
  return { user, setup };
}

export async function updateTherapistProfile(db: Db, actor: Actor, id: string, input: TherapistProfile) {
  await requireTherapist(db, id);
  return auditedUpdate(db, actor, 'users', id, pick(input), 'therapist.profile_updated');
}

export async function approveTherapist(db: Db, actor: Actor, id: string) {
  const pro = await requireTherapist(db, id);
  if (pro.verified) throw new ServiceError('This therapist is already approved.');
  const updated = await auditedUpdate(db, actor, 'users', id, {
    verified: true, verificationStatus: 'approved', verificationNote: null, verifiedAt: new Date().toISOString(), verifiedBy: actor.id,
  }, 'therapist.approved');
  await notify(db, id, { title: "You're approved", body: 'Your profile is now visible to clients and they can book sessions with you.', type: 'verification', link: '/pro' });
  await emailUser(db, id, (u) => emails.therapistApproved(u.email, u.name));
  return updated;
}

// Reject a pending application, or revoke an approval. Either way the therapist is hidden from clients.
export async function rejectTherapist(db: Db, actor: Actor, id: string, reasonInput: string) {
  const reason = reasonInput.trim();
  if (!reason) throw new ServiceError('Give the therapist a reason so they know what to fix.', { reason: 'Required' });
  const pro = await requireTherapist(db, id);
  const revoking = pro.verified;
  const updated = await auditedUpdate(db, actor, 'users', id, {
    verified: false, verificationStatus: 'rejected', verificationNote: reason, verifiedBy: actor.id,
  }, revoking ? 'therapist.approval_revoked' : 'therapist.rejected');
  await notify(db, id, {
    title: revoking ? 'Your approval was withdrawn' : 'Your application needs changes',
    body: reason, type: 'verification', link: '/pro/verification',
  });
  await emailUser(db, id, (u) => emails.therapistRejected(u.email, u.name, reason, revoking));
  return updated;
}

// Numbers shown on a therapist's page.
export async function therapistStats(db: Db, id: string) {
  const today = todayKey();
  const appts = db.collection<StoredDoc>('appointments');
  const [upcoming, completed, products, reviews] = await Promise.all([
    appts.countDocuments({ proId: id, status: 'booked', date: { $gte: today } }),
    appts.countDocuments({ proId: id, status: 'completed' }),
    db.collection('products').countDocuments({ sellerId: id }),
    db.collection('reviews').countDocuments({ proId: id }),
  ]);
  return { upcoming, completed, products, reviews };
}
