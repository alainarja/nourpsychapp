// Field descriptors shared by the server (fields.ts) and the browser (record-form.tsx).
// Kept free of zod and schemas so the client bundle stays small.
// 'boolean' = required yes/no (checkbox); 'tristate' = optional yes/no/not set (dropdown),
// so saving a form never turns an unset flag into `false`.
export type FieldKind = 'text' | 'textarea' | 'email' | 'number' | 'boolean' | 'tristate' | 'select' | 'multiselect' | 'lines' | 'paragraphs' | 'date' | 'time' | 'datetime' | 'json' | 'const';

export type FieldDef = {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean; // must have a value
  nullable: boolean; // an empty input saves null instead of removing the field
  options?: string[];
  constValue?: string;
};

// Separates the texts of a 'paragraphs' field (each text may itself span several lines).
export const PARAGRAPH_SEPARATOR = '\n---\n';

// Value shown in an input for a stored value.
export function toInputValue(field: FieldDef, value: unknown): string {
  if (value === undefined || value === null) return '';
  if (field.kind === 'json') return JSON.stringify(value, null, 2);
  if (field.kind === 'lines') return (value as string[]).join('\n');
  if (field.kind === 'paragraphs') return (value as string[]).join(PARAGRAPH_SEPARATOR);
  return String(value);
}
