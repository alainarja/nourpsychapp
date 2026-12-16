'use client';

import { useActionState, useState, useTransition } from 'react';
import type { FormState } from '@/app/actions/records';
import { toInputValue, type FieldDef } from '@/lib/admin/field-types';
import { Button, Notice, cx } from './ui';

const control = 'mt-1 block w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-navy focus:ring-2 focus:ring-navy-soft';

// `submitted` (raw values from a failed save) wins over the stored `value`.
function Field({ f, value, submitted, error }: { f: FieldDef; value: unknown; submitted?: string[]; error?: string }) {
  const id = `field-${f.name}`;
  const text = submitted ? (submitted[0] ?? '') : toInputValue(f, value);
  const checked = submitted ? submitted[submitted.length - 1] === 'true' : value === true;
  const border = error ? 'border-bad' : 'border-line';
  const hint = f.kind === 'lines' ? 'One per line'
    : f.kind === 'paragraphs' ? 'Separate entries with a line containing only ---'
    : f.kind === 'json' ? 'JSON'
    : f.kind === 'datetime' ? 'ISO date-time, e.g. 2026-01-31T09:00:00.000Z' : null;
  const wide = ['textarea', 'json', 'lines', 'paragraphs', 'multiselect'].includes(f.kind);

  let input;
  switch (f.kind) {
    case 'const':
      input = <div className="mt-1 rounded-lg bg-page px-3 py-2 text-sm text-muted">{f.constValue}</div>;
      break;
    case 'boolean':
      input = (
        <div className="mt-2 flex items-center gap-2">
          <input type="hidden" name={f.name} value="false" />
          <input id={id} type="checkbox" name={f.name} value="true" defaultChecked={checked} className="size-4 accent-navy" />
          <span className="text-sm text-muted">Yes</span>
        </div>
      );
      break;
    case 'tristate':
      input = (
        <select id={id} name={f.name} defaultValue={text} className={cx(control, border)}>
          <option value="">{f.nullable ? '(none)' : '(not set)'}</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      );
      break;
    case 'select':
      input = (
        <select id={id} name={f.name} defaultValue={text} className={cx(control, border)}>
          {!f.required && <option value="">{f.nullable ? '(none)' : '(not set)'}</option>}
          {f.options!.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
      break;
    case 'multiselect': {
      const selected = new Set(submitted ?? (Array.isArray(value) ? value.map(String) : []));
      input = (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {f.options!.map((o) => (
            <label key={o} className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" name={f.name} value={o} defaultChecked={selected.has(o)} className="size-4 accent-navy" />
              {o}
            </label>
          ))}
        </div>
      );
      break;
    }
    case 'textarea':
    case 'lines':
    case 'paragraphs':
    case 'json':
      input = (
        <textarea
          id={id}
          name={f.name}
          defaultValue={text}
          rows={f.kind === 'json' ? 8 : f.kind === 'paragraphs' ? 12 : f.kind === 'textarea' ? 6 : 4}
          spellCheck={f.kind !== 'json'}
          className={cx(control, border, f.kind === 'json' && 'font-mono text-xs')}
        />
      );
      break;
    default:
      input = (
        <input
          id={id}
          name={f.name}
          type={f.kind === 'number' ? 'number' : f.kind === 'email' ? 'email' : f.kind === 'date' ? 'date' : f.kind === 'time' ? 'time' : 'text'}
          step={f.kind === 'number' ? 'any' : undefined}
          defaultValue={text}
          className={cx(control, border)}
        />
      );
  }

  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {f.label}
        {f.required && f.kind !== 'boolean' && f.kind !== 'const' && <span className="text-bad"> *</span>}
        <span className="ml-2 font-mono text-xs font-normal text-faint">{f.name}</span>
      </label>
      {input}
      {error ? <p className="mt-1 text-xs text-bad">{error}</p> : hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function RecordForm({
  fields,
  record,
  action,
  submitLabel,
}: {
  fields: FieldDef[];
  record: Record<string, unknown>;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-5">
      {state.message && <Notice tone={state.ok ? 'ok' : 'bad'}>{state.message}</Notice>}
      {state.errors?._form && <Notice tone="bad">{state.errors._form}</Notice>}
      {/* Remount on each result so inputs show the saved record, or what was typed if saving failed. */}
      <div key={state.nonce ?? 0} className="grid gap-5 sm:grid-cols-2">
        {fields.map((f) => (
          <Field key={f.name} f={f} value={record[f.name]} submitted={state.submitted?.[f.name]} error={state.errors?.[f.name]} />
        ))}
      </div>
      <div className="flex gap-2 border-t border-line pt-4">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  );
}

// Two-step delete: no browser confirm() dialog.
export function DeleteButton({ action, label }: { action: () => Promise<FormState>; label: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  if (!confirming) {
    return <Button variant="secondary" className="text-bad" onClick={() => setConfirming(true)}>Delete</Button>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-ink">Delete this {label}? This can&apos;t be undone.</span>
      <Button
        variant="danger"
        disabled={pending}
        onClick={() => start(async () => {
          const result = await action();
          if (result?.message) setError(result.message);
        })}
      >
        {pending ? 'Deleting…' : 'Yes, delete'}
      </Button>
      <Button variant="secondary" disabled={pending} onClick={() => setConfirming(false)}>Cancel</Button>
      {error && <span className="text-sm text-bad">{error}</span>}
    </div>
  );
}
