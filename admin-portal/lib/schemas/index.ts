import type { z } from 'zod';
import {
  appointmentSchema, assessmentSchema, chatSchema, clinicalProfileSchema, favoriteSchema, goalSchema,
  medicationSchema, medLogSchema, medReminderSchema, moodSchema, noteSchema, prescriptionSchema, reviewSchema,
} from './care';
import { orderSchema, paymentMethodSchema, payoutSchema, paymentRecordSchema, productSchema, refundRequestSchema, refundSchema } from './commerce';
import { broadcastSchema, messageSchema, messageTemplateSchema, notificationSchema, reportSchema } from './comms';
import {
  assessmentDefinitionSchema, consentDocumentSchema, crisisLineSchema, mirrorRuleSchema, noteTemplateSchema, promoCodeSchema, settingsSchema,
} from './content';
import { orgMemberSchema, userSchema } from './people';

// One entry per MongoDB collection. Names match the app's AsyncStorage collections 1:1.
export const schemas = {
  users: userSchema,
  orgMembers: orgMemberSchema,
  appointments: appointmentSchema,
  reviews: reviewSchema,
  notes: noteSchema,
  assessments: assessmentSchema,
  medications: medicationSchema,
  prescriptions: prescriptionSchema,
  clinicalProfiles: clinicalProfileSchema,
  medLogs: medLogSchema,
  medReminders: medReminderSchema,
  moods: moodSchema,
  goals: goalSchema,
  chats: chatSchema,
  favorites: favoriteSchema,
  products: productSchema,
  orders: orderSchema,
  paymentMethods: paymentMethodSchema,
  payouts: payoutSchema,
  messages: messageSchema,
  notifications: notificationSchema,
  reports: reportSchema,
  // Content & settings (Phase 3)
  consentDocuments: consentDocumentSchema,
  assessmentDefinitions: assessmentDefinitionSchema,
  noteTemplates: noteTemplateSchema,
  mirrorRules: mirrorRuleSchema,
  crisisLines: crisisLineSchema,
  promoCodes: promoCodeSchema,
  settings: settingsSchema,
  // Operations (Phase 4)
  paymentRecords: paymentRecordSchema,
  refunds: refundSchema,
  refundRequests: refundRequestSchema,
  broadcasts: broadcastSchema,
  messageTemplates: messageTemplateSchema,
} as const;

export type CollectionName = keyof typeof schemas;
export type Doc<C extends CollectionName> = z.infer<(typeof schemas)[C]>;

export const COLLECTIONS = Object.keys(schemas) as CollectionName[];

export const isCollection = (name: string): name is CollectionName => name in schemas;

export * from './common';
export * from './people';
export * from './care';
export * from './commerce';
export * from './comms';
export * from './content';
