// Therapist profile vocabulary, copied from the app (src/data/matching.js) so portal-edited
// profiles match the Find My Match quiz. Moves into the database with app content in Phase 3.
export const SPECIALTIES = [
  'Anxiety, stress & worry', 'Depression & low mood', 'Trauma & PTSD', 'Relationships & attachment',
  'Self-esteem & confidence', 'Emotional regulation & anger', 'Grief & loss', 'Eating disorders & body image',
  'OCD & intrusive thoughts', 'ADHD & attention difficulties', 'Family & parenting', 'Life transitions & personal growth',
];

export const SERVICES = [
  'Individual therapy', 'Couples therapy', 'Family therapy', 'Child or adolescent therapy',
  'Psychological assessment', 'Psychiatric consultation',
];

export const GENDERS = [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }];

export const AGE_GROUPS = [
  { value: 'children', label: 'Children (under 12)' },
  { value: 'adolescents', label: 'Adolescents (12–17)' },
  { value: 'young-adults', label: 'Young adults (18–25)' },
  { value: 'adults', label: 'Adults (26–59)' },
  { value: 'older-adults', label: 'Older adults (60+)' },
];

export const MODALITIES = ['CBT', 'Psychodynamic', 'ACT', 'DBT', 'Integrative'];
export const LANGUAGES = ['English', 'Arabic', 'French', 'Spanish']; // src/db/actions.js LANGUAGES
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
