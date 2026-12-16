// Parses the People forms (FormData -> typed values + field errors). Pure, unit-testable.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const list = (form: FormData, key: string) => form.getAll(key).map(String).filter(Boolean);

function num(form: FormData, key: string, errors: Record<string, string>) {
  const raw = str(form, key);
  if (!raw) {
    errors[key] = 'Required';
    return undefined;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) errors[key] = 'Enter a number';
  return n;
}

export type Parsed = { values: Record<string, unknown>; errors: Record<string, string> };

export function parseTherapistForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const availability: Record<string, string[]> = {};
  for (let day = 0; day < 7; day++) {
    const times = str(form, `avail_${day}`).split(/[\s,;]+/).filter(Boolean);
    const bad = times.find((t) => !TIME.test(t));
    if (bad) errors[`avail_${day}`] = `"${bad}" is not a time like 09:00`;
    availability[day] = [...new Set(times)].sort();
  }
  const values: Record<string, unknown> = {
    name: str(form, 'name'),
    email: str(form, 'email'),
    proType: str(form, 'proType'),
    title: str(form, 'title'),
    license: str(form, 'license') || undefined,
    gender: str(form, 'gender') || null,
    location: str(form, 'location'),
    about: str(form, 'about'),
    languages: list(form, 'languages'),
    specialties: list(form, 'specialties'),
    services: list(form, 'services'),
    ageGroups: list(form, 'ageGroups'),
    modalities: list(form, 'modalities'),
    sessionTypes: list(form, 'sessionTypes'),
    price: num(form, 'price', errors),
    sessionLength: num(form, 'sessionLength', errors),
    cancellationHours: num(form, 'cancellationHours', errors),
    availability,
  };
  if (!values.name) errors.name = 'Required';
  if (!values.email) errors.email = 'Required';
  if (!values.title) errors.title = 'Required';
  if (!(values.languages as string[]).length) errors.languages = 'Pick at least one';
  if (!(values.sessionTypes as string[]).length) errors.sessionTypes = 'Pick at least one';
  return { values, errors };
}

export function parseOrgForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const values: Record<string, unknown> = {
    name: str(form, 'name'),
    email: str(form, 'email'),
    contactName: str(form, 'contactName'),
    plan: str(form, 'plan'),
    seats: num(form, 'seats', errors),
    sessionsPerMember: num(form, 'sessionsPerMember', errors),
  };
  for (const k of ['name', 'email', 'contactName']) if (!values[k]) errors[k] = 'Required';
  return { values, errors };
}

export function parseAccountForm(form: FormData): Parsed {
  const errors: Record<string, string> = {};
  const phone = str(form, 'phone');
  const values: Record<string, unknown> = { name: str(form, 'name'), email: str(form, 'email'), phone: phone || undefined };
  if (!values.name) errors.name = 'Required';
  if (!values.email) errors.email = 'Required';
  if (phone && !/^\+?[\d\s()-]{7,}$/.test(phone)) errors.phone = 'Enter a valid phone number';
  return { values, errors };
}
