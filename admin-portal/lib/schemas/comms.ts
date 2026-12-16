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
});
