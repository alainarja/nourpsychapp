import { z } from 'zod';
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
  status: z.enum(['paid', 'refunded']).optional(),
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
});
