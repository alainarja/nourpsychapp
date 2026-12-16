import { z } from 'zod';
import { base, count, dateKey, isoDateTime, money, ref, time } from './common';

export const ROLES = ['client', 'pro', 'org', 'admin'] as const;
export const PRO_TYPES = ['psychologist', 'psychiatrist'] as const;
export const VERIFICATION_STATUSES = ['not_submitted', 'pending', 'approved', 'rejected'] as const;
export const SESSION_MODES = ['online', 'in-person'] as const;
export const ORG_PLANS = ['starter', 'growth', 'enterprise'] as const;

// Fields shared by every role.
const account = {
  ...base,
  name: z.string().trim().min(1),
  email: z.email().transform((e) => e.toLowerCase()),
  password: z.string().nullable(), // argon2 hash; null = account cannot sign in with a password
  emailVerified: z.boolean(),
  consentedAt: isoDateTime.nullable(),
  consents: z.record(z.string(), z.boolean()).optional(),
  phone: z.string().optional(),
  twoFactor: z.boolean().optional(),
  suspended: z.boolean().optional(),
  suspendedAt: isoDateTime.nullable().optional(),
  notificationPrefs: z.record(z.string(), z.union([z.boolean(), z.string()])).optional(),
  privacy: z.record(z.string(), z.boolean()).optional(),
};

const verificationDoc = z.strictObject({
  type: z.string(),
  name: z.string(),
  uploadedAt: isoDateTime,
});

// Weekday "0" (Sunday) .. "6" -> bookable start times.
const availability = z.record(z.enum(['0', '1', '2', '3', '4', '5', '6']), z.array(time));

export const proSchema = z.strictObject({
  ...account,
  role: z.literal('pro'),
  proType: z.enum(PRO_TYPES),
  title: z.string(),
  license: z.string().optional(),
  verified: z.boolean(),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  verificationDocs: z.array(verificationDoc).optional(),
  verificationNote: z.string().nullable().optional(),
  verificationSubmittedAt: isoDateTime.optional(),
  verifiedAt: isoDateTime.optional(),
  verifiedBy: ref.optional(),
  about: z.string(),
  specialties: z.array(z.string()),
  services: z.array(z.string()),
  ageGroups: z.array(z.string()),
  modalities: z.array(z.string()),
  gender: z.string().nullable(),
  location: z.string(),
  languages: z.array(z.string()),
  sessionTypes: z.array(z.enum(SESSION_MODES)),
  price: money,
  sessionLength: z.number().int().positive(),
  cancellationHours: count,
  availability,
  timeZone: z.string().optional(),
  blockedDates: z.array(dateKey).optional(),
  rating: z.number().min(0).max(5).nullable(),
  reviews: count,
  payoutMethod: z.strictObject({ holder: z.string(), bank: z.string(), ibanLast4: z.string(), country: z.string() }).optional(),
  payoutSchedule: z.string().optional(),
  // Platform commission for this therapist (0–1). Missing or null = the default in Settings.
  sessionCommissionRate: z.number().min(0).max(1).nullable().optional(),
  marketplaceCommissionRate: z.number().min(0).max(1).nullable().optional(),
});

export const clientSchema = z.strictObject({
  ...account,
  role: z.literal('client'),
  orgId: ref.optional(),
  concern: z.string().optional(),
  approach: z.string().optional(),
  matchPrefs: z.record(z.string(), z.unknown()).optional(),
});

export const orgSchema = z.strictObject({
  ...account,
  role: z.literal('org'),
  contactName: z.string(),
  plan: z.enum(ORG_PLANS),
  seats: count,
  sessionsPerMember: count,
  proIds: z.array(ref),
});

export const adminSchema = z.strictObject({
  ...account,
  role: z.literal('admin'),
});

export const userSchema = z.discriminatedUnion('role', [clientSchema, proSchema, orgSchema, adminSchema]);
export type User = z.infer<typeof userSchema>;

export const orgMemberSchema = z.strictObject({
  ...base,
  orgId: ref,
  userId: ref.optional(), // set once the invite is accepted
  name: z.string(),
  email: z.email(),
  department: z.string(),
  status: z.enum(['invited', 'active', 'inactive']),
  sessionsUsed: count,
  lastInvitedAt: isoDateTime.optional(),
});
