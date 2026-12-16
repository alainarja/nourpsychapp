// How each collection appears in the portal's data browser.
import type { CollectionName } from '../schemas';

export type ColumnFormat = 'text' | 'date' | 'datetime' | 'money' | 'bool' | 'badge' | 'ref';
export type Column = { key: string; label: string; format?: ColumnFormat };
export type Group = 'People' | 'Care' | 'Marketplace' | 'Billing' | 'Communication';

export type CollectionConfig = {
  label: string;
  singular: string;
  group: Group;
  description: string;
  columns: Column[];
  search: string[]; // fields matched by the search box
  filters?: { key: string; label: string; options: string[] }[];
  titleField: string; // field used as the record's display name
  // Clinical and personal-wellbeing records: never browsable in the generic data browser.
  // They get purpose-built, audited screens later (see ADMIN_PORTAL_PLAN.md Phase 7).
  restricted?: boolean;
  canCreate?: boolean; // default true
  canDelete?: boolean; // default true
  note?: string;
};

export const COLLECTION_CONFIG: Record<CollectionName, CollectionConfig> = {
  users: {
    label: 'Users', singular: 'User', group: 'People', titleField: 'name',
    description: 'Clients, professionals, organizations and admins.',
    columns: [
      { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role', format: 'badge' },
      { key: 'verified', label: 'Verified', format: 'bool' }, { key: 'suspended', label: 'Suspended', format: 'bool' },
      { key: 'createdAt', label: 'Joined', format: 'date' },
    ],
    search: ['name', 'email'],
    filters: [{ key: 'role', label: 'Role', options: ['client', 'pro', 'org', 'admin'] }],
    // Accounts are created and deleted through the People screens (Phase 2): adding a therapist
    // issues a setup code, and deleting an account removes everything it owns.
    canCreate: false, canDelete: false,
    note: 'Raw account records. Use the Therapists, Clients and Organizations pages for approvals, setup codes, suspension and deletion: they notify the user and keep related data consistent. Passwords are never shown.',
  },
  orgMembers: {
    label: 'Org members', singular: 'Org member', group: 'People', titleField: 'name',
    description: 'Employees invited by an organization, and their session usage.',
    columns: [
      { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'orgId', label: 'Organization', format: 'ref' },
      { key: 'department', label: 'Department' }, { key: 'status', label: 'Status', format: 'badge' }, { key: 'sessionsUsed', label: 'Sessions used' },
    ],
    search: ['name', 'email', 'department'],
    filters: [{ key: 'status', label: 'Status', options: ['invited', 'active', 'inactive'] }],
  },
  appointments: {
    label: 'Appointments', singular: 'Appointment', group: 'Care', titleField: 'date',
    description: 'Booked, completed and cancelled sessions.',
    columns: [
      { key: 'date', label: 'Date' }, { key: 'time', label: 'Time' }, { key: 'proId', label: 'Professional', format: 'ref' },
      { key: 'clientId', label: 'Client', format: 'ref' }, { key: 'status', label: 'Status', format: 'badge' },
      { key: 'price', label: 'Price', format: 'money' }, { key: 'paymentStatus', label: 'Payment', format: 'badge' },
    ],
    search: ['proId', 'clientId', 'date', 'type'],
    filters: [
      { key: 'status', label: 'Status', options: ['booked', 'completed', 'cancelled'] },
      { key: 'mode', label: 'Mode', options: ['online', 'in-person'] },
    ],
  },
  reviews: {
    label: 'Reviews', singular: 'Review', group: 'Care', titleField: 'text',
    description: 'Client reviews of professionals.',
    columns: [
      { key: 'proId', label: 'Professional', format: 'ref' }, { key: 'clientId', label: 'Client', format: 'ref' },
      { key: 'rating', label: 'Rating' }, { key: 'text', label: 'Review' }, { key: 'hidden', label: 'Hidden', format: 'bool' },
      { key: 'createdAt', label: 'Date', format: 'date' },
    ],
    search: ['text', 'proId', 'clientId'],
  },
  notes: { label: 'Session notes', singular: 'Session note', group: 'Care', titleField: 'id', restricted: true, description: 'Therapist notes on clients.', columns: [], search: [] },
  assessments: { label: 'Assessments', singular: 'Assessment', group: 'Care', titleField: 'type', restricted: true, description: 'Self-assessment results (PHQ-9, GAD-7 …).', columns: [], search: [] },
  medications: { label: 'Medications', singular: 'Medication', group: 'Care', titleField: 'name', restricted: true, description: 'Medications prescribed by psychiatrists.', columns: [], search: [] },
  prescriptions: { label: 'Prescriptions', singular: 'Prescription', group: 'Care', titleField: 'medication', restricted: true, description: 'E-prescriptions.', columns: [], search: [] },
  clinicalProfiles: { label: 'Clinical profiles', singular: 'Clinical profile', group: 'Care', titleField: 'id', restricted: true, description: 'Allergies and conditions.', columns: [], search: [] },
  medLogs: { label: 'Medication logs', singular: 'Medication log', group: 'Care', titleField: 'date', restricted: true, description: 'Doses taken by clients.', columns: [], search: [] },
  medReminders: { label: 'Medication reminders', singular: 'Medication reminder', group: 'Care', titleField: 'id', restricted: true, description: 'Client reminder settings.', columns: [], search: [] },
  moods: { label: 'Mood check-ins', singular: 'Mood check-in', group: 'Care', titleField: 'mood', restricted: true, description: 'Client mood journal.', columns: [], search: [] },
  goals: { label: 'Goals', singular: 'Goal', group: 'Care', titleField: 'title', restricted: true, description: 'Client personal goals.', columns: [], search: [] },
  chats: { label: 'Mirror chats', singular: 'Mirror chat', group: 'Care', titleField: 'id', restricted: true, description: 'Conversations with Mirror AI.', columns: [], search: [] },
  favorites: {
    label: 'Favorites', singular: 'Favorite', group: 'Care', titleField: 'proId',
    description: 'Professionals saved by clients.',
    columns: [{ key: 'userId', label: 'Client', format: 'ref' }, { key: 'proId', label: 'Professional', format: 'ref' }, { key: 'createdAt', label: 'Saved', format: 'date' }],
    search: ['userId', 'proId'],
  },
  products: {
    label: 'Products', singular: 'Product', group: 'Marketplace', titleField: 'title',
    description: 'Workshops and digital resources sold by professionals.',
    columns: [
      { key: 'title', label: 'Title' }, { key: 'category', label: 'Category', format: 'badge' }, { key: 'sellerId', label: 'Seller', format: 'ref' },
      { key: 'price', label: 'Price', format: 'money' }, { key: 'format', label: 'Format' }, { key: 'date', label: 'Date' },
    ],
    search: ['title', 'subtitle', 'description'],
    filters: [{ key: 'category', label: 'Category', options: ['workshop', 'resource'] }],
  },
  orders: {
    label: 'Orders', singular: 'Order', group: 'Marketplace', titleField: 'id',
    description: 'Product purchases and workshop registrations.',
    columns: [
      { key: 'productId', label: 'Product', format: 'ref' }, { key: 'buyerId', label: 'Buyer', format: 'ref' },
      { key: 'sellerId', label: 'Seller', format: 'ref' }, { key: 'price', label: 'Price', format: 'money' }, { key: 'createdAt', label: 'Date', format: 'date' },
    ],
    search: ['productId', 'buyerId', 'sellerId'],
  },
  paymentMethods: {
    label: 'Payment methods', singular: 'Payment method', group: 'Billing', titleField: 'last4',
    description: 'Saved cards (brand and last 4 digits only).',
    columns: [
      { key: 'userId', label: 'User', format: 'ref' }, { key: 'brand', label: 'Brand' }, { key: 'last4', label: 'Last 4' },
      { key: 'expiry', label: 'Expiry' }, { key: 'isDefault', label: 'Default', format: 'bool' },
    ],
    search: ['userId', 'holder'],
  },
  payouts: {
    label: 'Payouts', singular: 'Payout', group: 'Billing', titleField: 'id',
    description: 'Payments to professionals.',
    columns: [
      { key: 'proId', label: 'Professional', format: 'ref' }, { key: 'amount', label: 'Amount', format: 'money' },
      { key: 'status', label: 'Status', format: 'badge' }, { key: 'createdAt', label: 'Requested', format: 'date' },
    ],
    search: ['proId'],
    filters: [{ key: 'status', label: 'Status', options: ['processing', 'paid', 'failed'] }],
  },
  messages: { label: 'Messages', singular: 'Message', group: 'Communication', titleField: 'id', restricted: true, description: 'Private messages between clients and professionals.', columns: [], search: [] },
  notifications: {
    label: 'Notifications', singular: 'Notification', group: 'Communication', titleField: 'title',
    description: 'In-app notifications sent to users.',
    columns: [
      { key: 'userId', label: 'User', format: 'ref' }, { key: 'title', label: 'Title' }, { key: 'type', label: 'Type', format: 'badge' },
      { key: 'read', label: 'Read', format: 'bool' }, { key: 'createdAt', label: 'Sent', format: 'datetime' },
    ],
    search: ['title', 'body', 'userId'],
    filters: [{ key: 'type', label: 'Type', options: ['booking', 'cancellation', 'reminder', 'message', 'order', 'workshop', 'review', 'verification', 'system'] }],
  },
  reports: {
    label: 'Reports', singular: 'Report', group: 'Communication', titleField: 'reason',
    description: 'Content reported for moderation.',
    columns: [
      { key: 'type', label: 'Type', format: 'badge' }, { key: 'targetId', label: 'Target' }, { key: 'reason', label: 'Reason' },
      { key: 'status', label: 'Status', format: 'badge' }, { key: 'reporterId', label: 'Reporter', format: 'ref' }, { key: 'createdAt', label: 'Reported', format: 'date' },
    ],
    search: ['reason', 'targetId'],
    filters: [{ key: 'status', label: 'Status', options: ['open', 'resolved', 'dismissed'] }],
  },
};

export const GROUPS: Group[] = ['People', 'Care', 'Marketplace', 'Billing', 'Communication'];
