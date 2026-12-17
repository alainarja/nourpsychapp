// How each collection appears in the portal's data browser.
import type { CollectionName } from '../schemas';

export type ColumnFormat = 'text' | 'date' | 'datetime' | 'money' | 'bool' | 'badge' | 'ref';
export type Column = { key: string; label: string; format?: ColumnFormat };
export type Group = 'People' | 'Care' | 'Marketplace' | 'Billing' | 'Communication' | 'Content';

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
  // Edited on a purpose-built page (with its own rules, e.g. consent versioning); not in the data browser.
  managedAt?: { href: string; label: string };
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
    managedAt: { href: '/appointments', label: 'Appointments' },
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
    managedAt: { href: '/reviews', label: 'Reviews' },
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
    managedAt: { href: '/money', label: 'Payments' },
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
    managedAt: { href: '/money/payouts', label: 'Payouts' },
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
    managedAt: { href: '/reports', label: 'Reports' },
    description: 'Content reported for moderation.',
    columns: [
      { key: 'type', label: 'Type', format: 'badge' }, { key: 'targetId', label: 'Target' }, { key: 'reason', label: 'Reason' },
      { key: 'status', label: 'Status', format: 'badge' }, { key: 'reporterId', label: 'Reporter', format: 'ref' }, { key: 'createdAt', label: 'Reported', format: 'date' },
    ],
    search: ['reason', 'targetId'],
    filters: [{ key: 'status', label: 'Status', options: ['open', 'resolved', 'dismissed'] }],
  },
  consentDocuments: {
    label: 'Consent documents', singular: 'Consent document', group: 'Content', titleField: 'title',
    description: 'Terms, privacy policy and other texts users accept, with every version.',
    columns: [], search: [], managedAt: { href: '/content/consents', label: 'Consents' },
  },
  assessmentDefinitions: {
    label: 'Assessments', singular: 'Assessment', group: 'Content', titleField: 'title',
    description: 'Screening questionnaires (PHQ-9, GAD-7): questions, answer options and score bands.',
    columns: [
      { key: 'title', label: 'Title' }, { key: 'name', label: 'Short name' }, { key: 'active', label: 'Active', format: 'bool' },
      { key: 'updatedAt', label: 'Updated', format: 'date' },
    ],
    search: ['title', 'name'],
    note: 'PHQ-9 and GAD-7 are validated instruments: changing their questions, options or bands changes what the scores mean. Fix wording or translations only, unless a clinician has approved the change.',
  },
  noteTemplates: {
    label: 'Note templates', singular: 'Note template', group: 'Content', titleField: 'label',
    description: 'Session-note formats (SOAP, DAP, BIRP) and drafting-assistant templates.',
    columns: [
      { key: 'label', label: 'Name' }, { key: 'kind', label: 'Used for', format: 'badge' }, { key: 'order', label: 'Order' },
      { key: 'active', label: 'Active', format: 'bool' },
    ],
    search: ['label', 'body'],
    filters: [{ key: 'kind', label: 'Used for', options: ['note', 'draft'] }],
    note: 'Placeholders: {{clientName}}, {{clientFirstName}}, {{proName}}, {{date}}, {{nextSession}}, {{observations}}, {{interventions}}, {{plan}}. Add a fallback after a bar: {{plan|To be agreed}}.',
  },
  mirrorRules: {
    label: 'Mirror replies', singular: 'Mirror reply', group: 'Content', titleField: 'label',
    description: 'Topic rules for Mirror’s offline replies, checked in order.',
    columns: [
      { key: 'order', label: 'Order' }, { key: 'label', label: 'Topic' }, { key: 'pattern', label: 'Matches' },
      { key: 'active', label: 'Active', format: 'bool' },
    ],
    search: ['label', 'pattern'],
    note: 'The first active rule (lowest order) whose pattern matches the message wins; one of its replies is picked at random. Separate replies with a line containing only ---. {{name}} is the client’s first name. Crisis messages are handled before these rules (see Settings → Mirror safety); test messages there too.',
  },
  crisisLines: {
    label: 'Crisis lines', singular: 'Crisis line', group: 'Content', titleField: 'name',
    description: 'Helplines on the “Get help now” screen, per country.',
    columns: [
      { key: 'country', label: 'Country', format: 'badge' }, { key: 'name', label: 'Name' }, { key: 'phone', label: 'Phone' },
      { key: 'primary', label: 'Main button', format: 'bool' }, { key: 'active', label: 'Active', format: 'bool' },
    ],
    search: ['name', 'phone', 'country'],
    note: 'Users see the lines for their country, plus those with country "*". The one marked as main button gets the large “Call” button. Check every number by calling it before activating.',
  },
  promoCodes: {
    label: 'Promo codes', singular: 'Promo code', group: 'Content', titleField: 'code',
    description: 'Discount codes accepted at checkout.',
    columns: [
      { key: 'code', label: 'Code' }, { key: 'kind', label: 'Type', format: 'badge' }, { key: 'value', label: 'Value' },
      { key: 'active', label: 'Active', format: 'bool' }, { key: 'redemptions', label: 'Used' }, { key: 'expiresAt', label: 'Expires', format: 'date' },
    ],
    search: ['code', 'description'],
    note: 'Percent: value 10 = 10% off. Amount: value 10 = $10 off. Employer-covered sessions never take a promo code.',
  },
  settings: {
    label: 'Settings', singular: 'Settings', group: 'Content', titleField: 'id',
    description: 'Fees, commission, default country, Mirror safety and matching vocabulary.',
    columns: [], search: [], managedAt: { href: '/settings', label: 'Settings' },
  },
  paymentRecords: {
    label: 'Payments received', singular: 'Payment received', group: 'Billing', titleField: 'id',
    description: 'Money received offline for sessions and orders.', managedAt: { href: '/money', label: 'Payments' },
    columns: [], search: [],
  },
  refunds: {
    label: 'Refunds', singular: 'Refund', group: 'Billing', titleField: 'id',
    description: 'Money given back to clients.', managedAt: { href: '/money', label: 'Payments' },
    columns: [], search: [],
  },
  refundRequests: {
    label: 'Refund requests', singular: 'Refund request', group: 'Billing', titleField: 'reason',
    description: 'Clients asking for their money back.', managedAt: { href: '/money/refunds', label: 'Refund requests' },
    columns: [], search: [],
  },
  broadcasts: {
    label: 'Broadcasts', singular: 'Broadcast', group: 'Communication', titleField: 'title',
    description: 'Notifications sent to many users at once.', managedAt: { href: '/notifications', label: 'Notifications' },
    columns: [], search: [],
  },
  messageTemplates: {
    label: 'Message templates', singular: 'Message template', group: 'Communication', titleField: 'name',
    description: 'Reusable texts for notifications.',
    columns: [{ key: 'name', label: 'Name' }, { key: 'title', label: 'Title' }, { key: 'createdAt', label: 'Created', format: 'date' }],
    search: ['name', 'title', 'body'],
    note: 'Pick one when sending a notification. {{name}} is replaced by the recipient’s first name.',
  },
};

export const GROUPS: Group[] = ['People', 'Care', 'Marketplace', 'Billing', 'Communication', 'Content'];
