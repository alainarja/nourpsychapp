// Turns a collection's zod schema into form fields, and form submissions back into values.
// Pure functions (no Next.js), shared by the server action and the form component.
import { z } from 'zod';
import { schemas, type CollectionName } from '../schemas';
import type { FieldDef } from './field-types';

export { toInputValue, type FieldDef, type FieldKind } from './field-types';

// Never edited through generic forms.
export const SYSTEM_FIELDS = new Set(['id', 'createdAt', 'updatedAt', 'password']);
const LONG_TEXT = new Set(['about', 'description', 'text', 'body', 'reason', 'instructions', 'resolution', 'verificationNote', 'reply', 'note']);

type JsonSchema = {
  type?: string | string[];
  format?: string;
  pattern?: string;
  enum?: string[];
  const?: string;
  anyOf?: JsonSchema[];
  items?: JsonSchema;
  'x-widget'?: 'textarea' | 'paragraphs'; // set with .meta() in lib/schemas/content.ts
  properties?: Record<string, JsonSchema>;
  required?: string[];
};

const labelize = (name: string) =>
  name.replace(/Id$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

// Users are a union of role-specific shapes; pick the one for this record's role.
export function schemaFor(collection: CollectionName, role?: string): z.ZodType {
  const schema = schemas[collection] as z.ZodType;
  if (collection !== 'users') return schema;
  const options = (schemas.users as unknown as { options: z.ZodObject[] }).options;
  return options.find((o) => (o.shape.role as z.ZodLiteral).value === role) ?? options[0];
}

function fieldFrom(name: string, prop: JsonSchema, required: boolean): FieldDef {
  let nullable = false;
  let s = prop;
  if (s.anyOf) {
    const nonNull = s.anyOf.filter((x) => x.type !== 'null');
    nullable = nonNull.length < s.anyOf.length;
    s = nonNull.length === 1 ? nonNull[0] : { type: 'object' };
  }
  let type = s.type;
  if (Array.isArray(type)) {
    nullable = nullable || type.includes('null');
    type = type.find((t) => t !== 'null');
  }
  const base = { name, label: labelize(name), required: required && !nullable, nullable };

  if (s['x-widget'] === 'paragraphs') return { ...base, kind: 'paragraphs' };
  if (s.const !== undefined) return { ...base, kind: 'const', constValue: String(s.const) };
  if (s.enum) return { ...base, kind: 'select', options: s.enum };
  if (type === 'boolean') return { ...base, kind: base.required ? 'boolean' : 'tristate' };
  if (type === 'number' || type === 'integer') return { ...base, kind: 'number' };
  if (type === 'string') {
    if (s.format === 'email') return { ...base, kind: 'email' };
    if (s.format === 'date') return { ...base, kind: 'date' };
    if (s.format === 'date-time') return { ...base, kind: 'datetime' };
    if (s.pattern === '^([01]\\d|2[0-3]):[0-5]\\d$') return { ...base, kind: 'time' };
    return { ...base, kind: LONG_TEXT.has(name) || s['x-widget'] === 'textarea' ? 'textarea' : 'text' };
  }
  if (type === 'array' && s.items?.enum) return { ...base, kind: 'multiselect', options: s.items.enum };
  if (type === 'array' && s.items?.type === 'string' && !s.items.format && !s.items.pattern) return { ...base, kind: 'lines' };
  return { ...base, kind: 'json' };
}

export function describeFields(collection: CollectionName, role?: string): FieldDef[] {
  const json = z.toJSONSchema(schemaFor(collection, role), { io: 'input', unrepresentable: 'any' }) as JsonSchema;
  const required = new Set(json.required ?? []);
  return Object.entries(json.properties ?? {})
    .filter(([name]) => !SYSTEM_FIELDS.has(name))
    .map(([name, prop]) => fieldFrom(name, prop, required.has(name)));
}

export type ParseResult = { values: Record<string, unknown>; errors: Record<string, string> };

// Reads submitted fields. A blank optional field is returned as `undefined` (the field is removed),
// a blank nullable field as `null`.
export function parseForm(fields: FieldDef[], form: FormData): ParseResult {
  const values: Record<string, unknown> = {};
  const errors: Record<string, string> = {};

  for (const f of fields) {
    if (f.kind === 'const') {
      values[f.name] = f.constValue;
      continue;
    }
    if (f.kind === 'boolean') {
      // A hidden "false" input precedes the checkbox, so the last value wins.
      const all = form.getAll(f.name);
      values[f.name] = all.length ? all[all.length - 1] === 'true' : f.required ? false : undefined;
      continue;
    }
    if (f.kind === 'multiselect') {
      values[f.name] = form.getAll(f.name).map(String);
      continue;
    }

    const raw = String(form.get(f.name) ?? '');
    const blank = raw.trim() === '';
    if (blank && f.kind !== 'text' && f.kind !== 'textarea') {
      if (f.nullable) values[f.name] = null;
      else if (f.required) errors[f.name] = 'Required';
      else values[f.name] = undefined;
      continue;
    }

    switch (f.kind) {
      case 'tristate':
        values[f.name] = raw === 'true';
        break;
      case 'number': {
        const n = Number(raw);
        if (Number.isFinite(n)) values[f.name] = n;
        else errors[f.name] = 'Enter a number';
        break;
      }
      case 'paragraphs':
        values[f.name] = raw.replace(/\r\n/g, '\n').split(/\n\s*---\s*\n/).map((p) => p.trim()).filter(Boolean);
        break;
      case 'lines':
        values[f.name] = raw.split('\n').map((l) => l.trim()).filter(Boolean);
        break;
      case 'json':
        try {
          values[f.name] = JSON.parse(raw);
        } catch {
          errors[f.name] = 'Invalid JSON';
        }
        break;
      case 'text':
      case 'textarea':
        // Text keeps an empty string when required; otherwise blank means "not set".
        values[f.name] = blank ? (f.required ? '' : f.nullable ? null : undefined) : raw.trim();
        break;
      default:
        values[f.name] = raw.trim();
    }
  }
  return { values, errors };
}
