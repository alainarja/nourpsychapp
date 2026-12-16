import { z } from 'zod';

// Shared building blocks. Ids are plain strings (the app's ids, e.g. "pro_nour").
// In MongoDB they are stored as `_id`; the repository maps `_id` <-> `id`.
export const id = z.string().min(1);
export const ref = id; // a reference to another collection's id

// The app keeps timestamps as ISO strings and calendar days as "YYYY-MM-DD" keys.
export const isoDateTime = z.iso.datetime();
export const dateKey = z.iso.date();
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM');
export const money = z.number().min(0);
export const count = z.number().int().min(0);

// Fields every stored record has.
export const base = {
  id,
  createdAt: isoDateTime,
  updatedAt: isoDateTime.optional(),
};
