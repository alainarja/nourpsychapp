import { z } from 'zod';
import { PAYMENT_STATUSES } from './care';
import { base, count, dateKey, isoDateTime, money, ref, time } from './common';

export const productSchema = z.strictObject({
  ...base,
  sellerId: ref,
  category: z.enum(['workshop', 'resource']),
  title: z.string().trim().min(1),
  subtitle: z.string().optional(),
  description: z.string(),
  price: money,
  // resource
  resourceType: z.string().optional(),
  // workshop
  format: z.enum(['live', 'recorded']).optional(),
  duration: z.number().int().positive().optional(), // minutes
  date: dateKey.optional(),
  time: time.optional(),
  mode: z.enum(['online', 'in-person']).optional(),
  seats: count.optional(),
  published: z.boolean().optional(), // the seller's own switch (draft / listed)
  // Every product is reviewed by an admin before clients can see it. A product the seller
  // changes goes back to "pending".
  reviewStatus: z.enum(['pending', 'approved', 'rejected']),
  reviewNote: z.string().nullable().optional(), // reason given when rejected
  reviewedAt: isoDateTime.optional(),
  reviewedBy: ref.optional(),
  submittedAt: isoDateTime.optional(),
});

export const orderSchema = z.strictObject({
  ...base,
  productId: ref,
  buyerId: ref,
  sellerId: ref,
  price: money,
  payment: z.record(z.string(), z.unknown()).nullable().optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  amountDue: money.optional(), // missing = price
  amountReceived: money.optional(),
  refunded: money.optional(), // money given back by hand
});

// Money received offline for a session or an order (cash, bank transfer …). Recorded by an admin, or by
// the therapist for their own sessions. Who received it decides who owes whom (see therapistEarnings).
export const paymentRecordSchema = z.strictObject({
  ...base,
  kind: z.enum(['session', 'order']),
  targetId: ref,
  payerId: ref,
  amount: money.refine((n) => n > 0, 'Must be more than 0'),
  method: z.enum(['cash', 'bank_transfer', 'card_terminal', 'other']),
  receivedBy: z.enum(['platform', 'therapist']),
  receivedOn: dateKey,
  note: z.string().optional(),
  recordedBy: ref,
});

// Money given back to a client by hand. One record per refund (a payment can be refunded in parts).
export const refundSchema = z.strictObject({
  ...base,
  kind: z.enum(['session', 'order']),
  targetId: ref, // appointment or order id
  userId: ref, // who gets the money
  amount: money.refine((n) => n > 0, 'Must be more than 0'),
  reason: z.string().min(1),
  paidBy: z.enum(['platform', 'therapist']).default('platform'), // who handed the money back
  requestId: ref.optional(),
  createdBy: ref,
});

// A client asking for their money back (from the app, Phase 5). The admin approves (full or part) or declines.
export const refundRequestSchema = z.strictObject({
  ...base,
  kind: z.enum(['session', 'order']),
  targetId: ref,
  userId: ref,
  reason: z.string().min(1),
  status: z.enum(['open', 'approved', 'declined']),
  decidedBy: ref.optional(),
  decidedAt: isoDateTime.optional(),
  decisionNote: z.string().optional(),
  refundId: ref.optional(),
});

export const paymentMethodSchema = z.strictObject({
  ...base,
  userId: ref,
  brand: z.string(),
  last4: z.string().regex(/^\d{4}$/),
  expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Expected MM/YY'),
  holder: z.string(),
  country: z.string().optional(),
  isDefault: z.boolean(),
});

export const payoutSchema = z.strictObject({
  ...base,
  proId: ref,
  amount: money,
  status: z.enum(['processing', 'paid', 'failed']),
  paidAt: isoDateTime.optional(),
  reference: z.string().optional(), // bank transfer reference
  failureReason: z.string().optional(),
  ibanLast4: z.string().optional(), // account it was sent to (snapshot)
  createdBy: ref.optional(),
});
