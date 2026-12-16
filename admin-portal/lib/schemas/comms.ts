import { z } from 'zod';
import { base, isoDateTime, ref } from './common';

export const NOTIFICATION_TYPES = [
  'booking', 'cancellation', 'reminder', 'message', 'order', 'workshop', 'review', 'verification', 'system',
] as const;

export const messageSchema = z.strictObject({
  ...base,
  threadId: z.string(), // sorted "<idA>__<idB>"
  fromId: ref,
  toId: ref,
  text: z.string(),
  read: z.boolean(),
});

export const notificationSchema = z.strictObject({
  ...base,
  userId: ref,
  title: z.string(),
  body: z.string(),
  type: z.enum(NOTIFICATION_TYPES),
  link: z.string().nullable(), // an app route, e.g. "/client/therapy"
  read: z.boolean(),
});

export const reportSchema = z.strictObject({
  ...base,
  type: z.enum(['review', 'user', 'message', 'product']),
  targetId: ref,
  reason: z.string(),
  status: z.enum(['open', 'resolved', 'dismissed']),
  reporterId: ref,
  resolvedBy: ref.optional(),
  resolvedAt: isoDateTime.optional(),
  resolution: z.string().optional(),
  actionTaken: z.enum(['none', 'review_hidden', 'user_suspended', 'product_hidden', 'message_removed']).optional(),
});

// A notification sent by an admin to many people at once (history of what was sent to whom).
export const AUDIENCES = ['all', 'client', 'pro', 'org', 'organization', 'user'] as const;
export const broadcastSchema = z.strictObject({
  ...base,
  audience: z.enum(AUDIENCES), // role, every member of one organization, or one user
  targetId: ref.optional(), // organization or user id
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(500),
  link: z.string().nullable(),
  email: z.boolean(), // also sent by email
  recipients: z.number().int().min(0),
  createdBy: ref,
});

// Reusable texts for broadcasts and one-off notifications.
export const messageTemplateSchema = z.strictObject({
  ...base,
  name: z.string().trim().min(1),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(500).meta({ 'x-widget': 'textarea' }),
  link: z.string().optional(),
});
