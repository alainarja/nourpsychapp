// Parses the Content and Settings forms (FormData -> values + field errors). Pure, unit-testable.
// Schema rules (lengths, ranges) are checked again by the repository on save.
const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const optional = (form: FormData, key: string) => str(form, key) || undefined;
const lines = (form: FormData, key: string) => str(form, key).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const paragraphs = (form: FormData, key: string) =>
  String(form.get(key) ?? '').replace(/\r\n/g, '\n').split(/\n\s*---\s*\n/).map((p) => p.trim()).filter(Boolean);

export type Parsed = { values: Record<string, unknown>; errors: Record<string, string> };

function number(form: FormData, key: string, errors: Record<string, string>, { min = 0, max = Infinity } = {}) {
  const raw = str(form, key);
  const n = Number(raw);
  if (!raw) errors[key] = 'Required';
  else if (!Number.isFinite(n) || n < min || n > max) errors[key] = max === Infinity ? `Enter a number of at least ${min}` : `Enter a number from ${min} to ${max}`;
  return n;
}

export function parseConsentForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const values = {
    title: str(form, 'title'),
    summary: str(form, 'summary'),
    body: optional(form, 'body'),
    titleAr: optional(form, 'titleAr'),
    summaryAr: optional(form, 'summaryAr'),
    bodyAr: optional(form, 'bodyAr'),
    required: form.getAll('required').at(-1) === 'true',
    roles: form.getAll('roles').map(String),
    changeNote: optional(form, 'changeNote'),
  };
  if (!values.title) errors.title = 'Required';
  if (!values.summary) errors.summary = 'Required';
  if (!values.roles.length) errors.roles = 'Pick at least one';
  return { values, errors };
}

// "12.5" -> 0.125; empty -> null (use the default / not decided).
export function percentField(form: FormData, name: string, errors: Record<string, string>) {
  return str(form, name) ? Math.round(number(form, name, errors, { max: 100 }) * 100) / 10000 : null;
}

export function parseCommissionForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const values = {
    sessionCommissionRate: percentField(form, 'sessionCommissionPercent', errors),
    marketplaceCommissionRate: percentField(form, 'marketplaceCommissionPercent', errors),
  };
  return { values, errors };
}

export function parsePlatformForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const values: Record<string, unknown> = {
    currency: str(form, 'currency').toUpperCase(),
    platformFee: number(form, 'platformFee', errors),
    sessionCommissionRate: percentField(form, 'sessionCommissionPercent', errors),
    marketplaceCommissionRate: percentField(form, 'commissionPercent', errors),
    defaultCountry: str(form, 'defaultCountry').toUpperCase(),
    supportEmail: str(form, 'supportEmail'),
  };
  if (!/^[A-Z]{3}$/.test(String(values.currency))) errors.currency = 'Three-letter code, e.g. USD';
  if (!/^[A-Z]{2}$/.test(String(values.defaultCountry))) errors.defaultCountry = 'Two-letter code, e.g. LB';
  if (!values.supportEmail) errors.supportEmail = 'Required';
  return { values, errors };
}

const compiles = (p: string) => {
  try {
    new RegExp(p, 'i');
    return true;
  } catch {
    return false;
  }
};

export function parseMirrorForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const values = {
    crisisPatterns: lines(form, 'crisisPatterns'),
    crisisReply: str(form, 'crisisReply'),
    quickPrompts: lines(form, 'quickPrompts'),
    fallbacks: paragraphs(form, 'fallbacks'),
  };
  const bad = values.crisisPatterns.find((p) => !compiles(p));
  if (bad) errors.crisisPatterns = `“${bad}” is not a valid pattern`;
  if (!values.crisisPatterns.length) errors.crisisPatterns = 'Keep at least one crisis pattern';
  if (!values.crisisReply) errors.crisisReply = 'Required';
  if (!values.fallbacks.length) errors.fallbacks = 'Keep at least one fallback reply';
  return { values, errors };
}

// "value | label | detail" per line; label defaults to the value.
export function parseOptionLines(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [value, label, detail] = l.split('|').map((p) => p.trim());
    return { value, label: label || value, ...(detail ? { detail } : {}) };
  });
}

export const optionLines = (options: { value: string; label: string; detail?: string }[]) =>
  options.map((o) => [o.value, o.label !== o.value || o.detail ? o.label : null, o.detail ?? null].filter((x) => x !== null).join(' | ')).join('\n');

export function parseMatchingForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const keys = form.getAll('questionKey').map(String);
  const values = {
    specialties: lines(form, 'specialties'),
    services: lines(form, 'services'),
    languages: lines(form, 'languages'),
    modalities: parseOptionLines(str(form, 'modalities')),
    ageGroups: parseOptionLines(str(form, 'ageGroups')),
    questions: keys.map((key) => ({ key, title: str(form, `q_${key}_title`), ...(optional(form, `q_${key}_hint`) ? { hint: str(form, `q_${key}_hint`) } : {}) })),
  };
  for (const k of ['specialties', 'services', 'languages', 'modalities', 'ageGroups'] as const) {
    const list = values[k] as (string | { value: string })[];
    const ids = list.map((x) => (typeof x === 'string' ? x : x.value));
    if (!ids.length) errors[k] = 'Keep at least one';
    const dupe = ids.find((v, i) => ids.indexOf(v) !== i);
    if (dupe) errors[k] = `“${dupe}” is listed twice`;
  }
  for (const q of values.questions) if (!q.title) errors[`q_${q.key}_title`] = 'Required';
  return { values, errors };
}
