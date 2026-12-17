import { z } from 'zod';
import { base, dateKey, isoDateTime, money, ref, time } from './common';
import { SESSION_MODES } from './people';

export const PAYMENT_STATUSES = ['unpaid', 'partially_paid', 'paid'] as const;

// Booking details from checkout. Payments are offline (cash, bank transfer): no card is charged in the
// app, so brand/last4 stay null. What was actually received is in paymentRecords.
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
  // Offline payments. Status follows amountReceived vs amountDue (an employer-covered session is due 0).
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  amountDue: money.optional(), // missing = price
  amountReceived: money.optional(),
  payment: payment.nullable().optional(),
  refunded: money.optional(), // money given back by hand, shown separately from the status
  cancelledBy: z.enum(['client', 'pro', 'admin']).optional(),
  cancelledAt: isoDateTime.optional(),
  cancelReason: z.string().optional(),
  completedAt: isoDateTime.optional(),
  rescheduledFrom: z.strictObject({ date: dateKey, time }).optional(), // last previous slot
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
  replyEditedBy: ref.optional(), // set when an admin edited the therapist's reply
  hidden: z.boolean().optional(),
  hiddenReason: z.string().optional(),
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

