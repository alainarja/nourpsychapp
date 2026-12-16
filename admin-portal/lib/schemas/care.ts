import { z } from 'zod';
import { base, dateKey, isoDateTime, money, ref, time } from './common';
import { SESSION_MODES } from './people';

// Session payment captured at checkout (card details are never stored, only brand/last4).
const payment = z.strictObject({
  methodId: ref.nullable(),
  brand: z.string().nullable(),
  last4: z.string().nullable(),
  amount: money,
  discount: money,
  promo: z.string().nullable(),
  coveredBy: ref.nullable(), // org id when the employer pays
});

export const appointmentSchema = z.strictObject({
  ...base,
  proId: ref,
  clientId: ref,
  date: dateKey,
  time,
  mode: z.enum(SESSION_MODES),
  status: z.enum(['booked', 'completed', 'cancelled']),
  price: money,
  type: z.string(),
  paymentStatus: z.enum(['unpaid', 'paid', 'refunded']).optional(),
  payment: payment.nullable().optional(),
  cancelledBy: z.enum(['client', 'pro', 'admin']).optional(),
  reviewed: z.boolean().optional(),
});

export const reviewSchema = z.strictObject({
  ...base,
  proId: ref,
  clientId: ref,
  appointmentId: ref.optional(), // absent on reviews imported without a session record
  rating: z.number().int().min(1).max(5),
  text: z.string(),
  anonymous: z.boolean(),
  reply: z.string().optional(),
  replyAt: isoDateTime.optional(),
  hidden: z.boolean().optional(),
});

// Clinical records: sensitive. Admin access is restricted in later phases.
export const noteSchema = z.strictObject({
  ...base,
  proId: ref,
  clientId: ref,
  text: z.string(),
  template: z.string().nullable().optional(),
});

export const assessmentSchema = z.strictObject({
  ...base,
  userId: ref,
  administeredBy: ref,
  type: z.string(),
  score: z.number(),
  band: z.string(),
  risk: z.boolean(),
  answers: z.array(z.number().nullable()),
});

export const medicationSchema = z.strictObject({
  ...base,
  clientId: ref,
  proId: ref,
  name: z.string(),
  dose: z.string(),
  frequency: z.string(),
  startDate: z.union([dateKey, z.literal('')]).optional(),
  endDate: dateKey.optional(),
  instructions: z.string().optional(),
  status: z.enum(['active', 'stopped']),
});

export const prescriptionSchema = z.strictObject({
  ...base,
  clientId: ref,
  proId: ref,
  medication: z.string(),
  dose: z.string(),
  quantity: z.number().int().positive(),
  refills: z.number().int().min(0).max(12),
  pharmacy: z.string(),
  status: z.enum(['draft', 'sent']),
  sentAt: isoDateTime.optional(),
});

export const clinicalProfileSchema = z.strictObject({
  ...base,
  proId: ref,
  clientId: ref,
  allergies: z.string(),
  conditions: z.string(),
});

export const medLogSchema = z.strictObject({
  ...base,
  userId: ref,
  medicationId: ref,
  date: dateKey,
});

export const medReminderSchema = z.strictObject({
  ...base,
  userId: ref,
  medicationId: ref,
  enabled: z.boolean(),
  times: z.array(time),
});

// Client wellbeing
export const moodSchema = z.strictObject({
  ...base,
  userId: ref,
  mood: z.enum(['good', 'calm', 'stressed', 'anxious', 'sad']),
  note: z.string(),
});

export const goalSchema = z.strictObject({
  ...base,
  userId: ref,
  title: z.string(),
  done: z.boolean(),
});

export const chatSchema = z.strictObject({
  ...base,
  userId: ref,
  from: z.enum(['user', 'ai']),
  text: z.string(),
  crisis: z.boolean().optional(),
  asksGoal: z.boolean().optional(),
});

export const favoriteSchema = z.strictObject({
  ...base,
  userId: ref,
  proId: ref,
});

