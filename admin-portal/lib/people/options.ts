// Fixed option lists for the People forms. The matching vocabulary (specialties, services,
// languages, approaches, age groups) lives in the database: Settings → Matching.
export const GENDERS = [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }];

export const SESSION_LENGTHS = [25, 45];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const VERIFICATION_LABELS: Record<string, string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
  not_submitted: 'Not submitted',
};

// Organization plans (src/components/org/plans.js).
export const PLANS = [
  { id: 'starter', name: 'Starter', sessionsPerMember: 3, maxSeats: 25 },
  { id: 'growth', name: 'Growth', sessionsPerMember: 6, maxSeats: 250 },
  { id: 'enterprise', name: 'Enterprise', sessionsPerMember: 12, maxSeats: null },
] as const;
