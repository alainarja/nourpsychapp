'use client';

import { useActionState, useState, useTransition, type ReactNode } from 'react';
import type { ActionState } from '@/lib/admin/run-action';
import { GENDERS, PLANS, SESSION_LENGTHS, WEEKDAYS } from '@/lib/people/options';
import { Button, LinkButton, Notice, cx } from './ui';

export type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;
export type Option = { value: string; label: string };
export const opts = (list: readonly string[]): Option[] => list.map((v) => ({ value: v, label: v }));

export const control = 'mt-1 block w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-navy focus:ring-2 focus:ring-navy-soft';

// ── Field helpers (read the echoed value after a failed save, else the stored one) ──

// `prefix` keeps input ids unique when two forms share a page.
export type Ctx = { state: ActionState; record: Record<string, unknown>; prefix?: string };

export function current(ctx: Ctx, name: string): string {
  const s = ctx.state.submitted?.[name];
  if (s) return s[0] ?? '';
  const v = ctx.record[name];
  return v === undefined || v === null ? '' : String(v);
}

export function currentList(ctx: Ctx, name: string): string[] {
  if (ctx.state.submitted) return ctx.state.submitted[name] ?? [];
  const v = ctx.record[name];
  return Array.isArray(v) ? v.map(String) : [];
}

export function Label({ htmlFor, children, required }: { htmlFor?: string; children: ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
      {children}
      {required && <span className="text-bad"> *</span>}
    </label>
  );
}

export const ErrorText = ({ ctx, name, hint }: { ctx: Ctx; name: string; hint?: string }) => {
  const error = ctx.state.errors?.[name];
  if (error) return <p className="mt-1 text-xs text-bad">{error}</p>;
  return hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null;
};

export function Text({ ctx, name, label, required, type = 'text', hint, wide, placeholder }: { ctx: Ctx; name: string; label: string; required?: boolean; type?: string; hint?: string; wide?: boolean; placeholder?: string }) {
  const id = `${ctx.prefix ?? 'f'}-${name}`;
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <Label htmlFor={id} required={required}>{label}</Label>
      <input
        id={id} name={name} type={type} defaultValue={current(ctx, name)} placeholder={placeholder}
        step={type === 'number' ? 'any' : undefined}
        className={cx(control, ctx.state.errors?.[name] ? 'border-bad' : 'border-line')}
      />
      <ErrorText ctx={ctx} name={name} hint={hint} />
    </div>
  );
}

export function TextArea({ ctx, name, label, rows = 4 }: { ctx: Ctx; name: string; label: string; rows?: number }) {
  const id = `${ctx.prefix ?? 'f'}-${name}`;
  return (
    <div className="sm:col-span-2">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} name={name} rows={rows} defaultValue={current(ctx, name)} className={cx(control, ctx.state.errors?.[name] ? 'border-bad' : 'border-line')} />
      <ErrorText ctx={ctx} name={name} />
    </div>
  );
}

export function Select({ ctx, name, label, options, required, empty }: { ctx: Ctx; name: string; label: string; options: Option[]; required?: boolean; empty?: string }) {
  const id = `${ctx.prefix ?? 'f'}-${name}`;
  return (
    <div>
      <Label htmlFor={id} required={required}>{label}</Label>
      <select id={id} name={name} defaultValue={current(ctx, name)} className={cx(control, ctx.state.errors?.[name] ? 'border-bad' : 'border-line')}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ErrorText ctx={ctx} name={name} />
    </div>
  );
}

// Checkbox chips (multi-select).
export function Chips({ ctx, name, label, options, required }: { ctx: Ctx; name: string; label: string; options: Option[]; required?: boolean }) {
  const selected = new Set(currentList(ctx, name));
  return (
    <fieldset className="sm:col-span-2">
      <legend className="text-sm font-medium text-ink">{label}{required && <span className="text-bad"> *</span>}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="checkbox" name={name} value={o.value} defaultChecked={selected.has(o.value)} className="peer sr-only" />
            <span className="inline-block rounded-full border border-line px-3 py-1 text-sm text-ink transition-colors peer-checked:border-navy peer-checked:bg-navy peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-navy hover:border-tan">
              {o.label}
            </span>
          </label>
        ))}
      </div>
      <ErrorText ctx={ctx} name={name} />
    </fieldset>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-5 first:border-t-0 first:pt-0">
      <h2 className="mb-4 font-semibold text-ink">{title}</h2>
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

export function FormShell({ state, pending, submitLabel, children }: { state: ActionState; pending: boolean; submitLabel: string; children: ReactNode }) {
  return (
    <>
      {state.message && <Notice tone={state.ok ? 'ok' : 'bad'}>{state.message}</Notice>}
      {/* Remount on each result so inputs show the saved values, or what was typed if saving failed. */}
      <div key={state.nonce ?? 0} className="space-y-6">{children}</div>
      <div className="flex gap-2 border-t border-line pt-4">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : submitLabel}</Button>
      </div>
    </>
  );
}

// ── Setup code ──────────────────────────────────────────────────────────────

const expiry = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export function SetupCodePanel({ setup }: { setup: NonNullable<ActionState['setup']> }) {
  const [copied, setCopied] = useState(false);
  const message = `Your Shift & Thrive account is ready. Open the app, tap "Have a setup code?" on the sign-in screen and enter:\n\nEmail: ${setup.email}\nSetup code: ${setup.code}\n\nThe code works once and expires on ${expiry(setup.expiresAt)}.`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="rounded-xl border border-tan bg-sand p-4">
      <p className="text-sm text-ink">Setup code for <strong>{setup.email}</strong>:</p>
      <p className="my-3 font-mono text-3xl font-semibold tracking-[0.2em] text-navy select-all">{setup.code}</p>
      <p className="text-xs text-muted">
        Works once, expires {expiry(setup.expiresAt)}. It is shown only now; generating a new one cancels this one.{' '}
        {setup.delivery === 'sent' ? 'It has been emailed to them; you can also send it yourself.'
          : setup.delivery === 'logged' ? 'Email is not configured here (development): it went to the Emails page instead. Send it yourself.'
          : 'The email could not be sent. Send it yourself.'}
      </p>
      <Button type="button" variant="secondary" className="mt-3" onClick={copy}>{copied ? 'Copied ✓' : 'Copy message to send'}</Button>
    </div>
  );
}

export function SetupCodeControl({ action, pendingUntil, hasPassword }: { action: () => Promise<ActionState>; pendingUntil: string | null; hasPassword: boolean }) {
  const [state, setState] = useState<ActionState>({});
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const generate = () => start(async () => {
    setConfirming(false);
    setState(await action());
  });

  if (state.setup) return <SetupCodePanel setup={state.setup} />;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        {hasPassword ? 'Password set. ' : 'No password yet. '}
        {pendingUntil ? `An unused code is valid until ${expiry(pendingUntil)}.` : 'No active setup code.'}
      </p>
      {state.message && <Notice tone="bad">{state.message}</Notice>}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ink">{hasPassword ? 'They will be able to choose a new password with it.' : 'Any earlier code stops working.'}</span>
          <Button type="button" disabled={pending} onClick={generate}>{pending ? 'Generating…' : 'Generate'}</Button>
          <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      ) : (
        <Button type="button" variant="secondary" onClick={() => (hasPassword || pendingUntil ? setConfirming(true) : generate())} disabled={pending}>
          {pendingUntil || hasPassword ? 'New setup code' : 'Generate setup code'}
        </Button>
      )}
    </div>
  );
}

// ── Small actions ───────────────────────────────────────────────────────────

// A button that runs a bound server action, optionally after a second "are you sure" click.
export function ActionButton({ action, children, variant = 'secondary', confirm, className }: {
  action: () => Promise<ActionState>; children: ReactNode; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; confirm?: string; className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const runIt = () => start(async () => {
    const result = await action();
    setConfirming(false);
    setError(result && !result.ok ? result.message : undefined);
  });

  if (confirm && confirming) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink">{confirm}</span>
        <Button type="button" variant={variant === 'secondary' ? 'primary' : variant} disabled={pending} onClick={runIt}>{pending ? 'Working…' : 'Yes'}</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirming(false)}>Cancel</Button>
        {error && <span className="text-sm text-bad">{error}</span>}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" variant={variant} className={className} disabled={pending} onClick={() => (confirm ? setConfirming(true) : runIt())}>
        {pending ? 'Working…' : children}
      </Button>
      {error && <span className="text-sm text-bad">{error}</span>}
    </span>
  );
}

// Opens a short form asking for a reason (reject, revoke, suspend).
export function ReasonAction({ action, label, title, placeholder, submitLabel, required, variant = 'secondary' }: {
  action: Action; label: string; title: string; placeholder: string; submitLabel: string; required?: boolean; variant?: 'secondary' | 'danger';
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, {});
  if (!open || state.ok) {
    return <Button type="button" variant={variant} className={variant === 'secondary' ? 'text-bad' : undefined} onClick={() => setOpen(true)}>{label}</Button>;
  }
  return (
    <form action={formAction} className="w-full space-y-2 rounded-xl border border-line bg-page p-3">
      <label htmlFor="reason" className="text-sm font-medium text-ink">{title}{required && <span className="text-bad"> *</span>}</label>
      <textarea id="reason" name="reason" rows={3} placeholder={placeholder} autoFocus defaultValue={state.submitted?.reason?.[0]} className={cx(control, state.errors?.reason ? 'border-bad' : 'border-line')} />
      {state.message && !state.ok && <p className="text-xs text-bad">{state.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={pending}>{pending ? 'Working…' : submitLabel}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

// ── Created confirmation (therapist / organization) ─────────────────────────

function Created({ state, what, addAnother }: { state: ActionState; what: string; addAnother: string }) {
  return (
    <div className="space-y-5">
      <Notice tone="ok">{state.created!.name} was added. {what}</Notice>
      {state.setup && <SetupCodePanel setup={state.setup} />}
      <div className="flex flex-wrap gap-2">
        <LinkButton href={state.created!.href}>Open {state.created!.name}</LinkButton>
        {/* Full page load so the form starts empty. */}
        <a href={addAnother} className="inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-medium text-navy hover:bg-navy-soft">Add another</a>
      </div>
    </div>
  );
}

// ── Therapist form ──────────────────────────────────────────────────────────

const DAY_DEFAULT = (record: Record<string, unknown>, day: number) => {
  const a = record.availability as Record<string, string[]> | undefined;
  return (a?.[day] ?? []).join(', ');
};

// Answer lists come from Settings → Matching, so profiles always match the Find My Match quiz.
export type Vocabulary = { specialties: string[]; services: string[]; languages: string[]; modalities: string[]; ageGroups: Option[] };

// Keeps values a profile already has, even if they were later removed from the vocabulary.
const withCurrent = (options: Option[], values: unknown) => {
  const extra = (Array.isArray(values) ? values.map(String) : []).filter((v) => !options.some((o) => o.value === v));
  return [...options, ...extra.map((v) => ({ value: v, label: `${v} (no longer listed)` }))];
};

export function TherapistForm({ action, therapist, vocab }: { action: Action; therapist?: Record<string, unknown>; vocab: Vocabulary }) {
  const [state, formAction, pending] = useActionState(action, {});
  if (state.created) return <Created state={state} what="Their account is approved and ready; they set their password with the code below." addAnother="/therapists/new" />;

  const record = therapist ?? { proType: 'psychologist', sessionLength: 45, cancellationHours: 24, sessionTypes: ['online'], languages: ['English'] };
  const ctx: Ctx = { state, record };
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel={therapist ? 'Save profile' : 'Add therapist'}>
        <Section title="Account">
          <Text ctx={ctx} name="name" label="Full name" required placeholder="Dr. Rana Haddad" />
          <Text ctx={ctx} name="email" label="Email" type="email" required hint={therapist ? 'They sign in with this email.' : 'The setup code is tied to this email.'} />
        </Section>
        <Section title="Professional details">
          <Select ctx={ctx} name="proType" label="Type" required options={[{ value: 'psychologist', label: 'Psychologist' }, { value: 'psychiatrist', label: 'Psychiatrist (can prescribe)' }]} />
          <Text ctx={ctx} name="title" label="Title shown to clients" required placeholder="Clinical Psychologist" />
          <Text ctx={ctx} name="license" label="License number" />
          <Select ctx={ctx} name="gender" label="Gender" options={GENDERS} empty="Not specified" />
          <Text ctx={ctx} name="location" label="City / location" placeholder="Beirut" />
          <TextArea ctx={ctx} name="about" label="About (shown on their profile)" />
        </Section>
        <Section title="Matching">
          <Chips ctx={ctx} name="languages" label="Languages" required options={withCurrent(opts(vocab.languages), record.languages)} />
          <Chips ctx={ctx} name="specialties" label="Specialties" options={withCurrent(opts(vocab.specialties), record.specialties)} />
          <Chips ctx={ctx} name="services" label="Services" options={withCurrent(opts(vocab.services), record.services)} />
          <Chips ctx={ctx} name="ageGroups" label="Age groups" options={withCurrent(vocab.ageGroups, record.ageGroups)} />
          <Chips ctx={ctx} name="modalities" label="Approaches" options={withCurrent(opts(vocab.modalities), record.modalities)} />
        </Section>
        <Section title="Sessions & pricing">
          <Chips ctx={ctx} name="sessionTypes" label="Session types" required options={[{ value: 'online', label: 'Online' }, { value: 'in-person', label: 'In person' }]} />
          <Text ctx={ctx} name="price" label="Price per session (USD)" type="number" required />
          <Select ctx={ctx} name="sessionLength" label="Session length" required options={SESSION_LENGTHS.map((m) => ({ value: String(m), label: `${m} minutes` }))} />
          <Text ctx={ctx} name="cancellationHours" label="Free cancellation up to (hours before)" type="number" required />
        </Section>
        <section className="border-t border-line pt-5">
          <h2 className="font-semibold text-ink">Weekly availability</h2>
          <p className="mb-4 text-sm text-muted">Session start times, separated by commas (e.g. 09:00, 10:00, 14:30). Leave a day empty if they don&apos;t work.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {WEEKDAYS.map((day, i) => {
              const name = `avail_${i}`;
              const value = state.submitted ? (state.submitted[name]?.[0] ?? '') : DAY_DEFAULT(record, i);
              return (
                <div key={day} className="flex items-start gap-3">
                  <label htmlFor={`f-${name}`} className="w-24 shrink-0 pt-3 text-sm text-ink">{day}</label>
                  <div className="flex-1">
                    <input id={`f-${name}`} name={name} defaultValue={value} placeholder="Not available" className={cx(control, state.errors?.[name] ? 'border-bad' : 'border-line')} />
                    {state.errors?.[name] && <p className="mt-1 text-xs text-bad">{state.errors[name]}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </FormShell>
    </form>
  );
}

// ── Organization form ───────────────────────────────────────────────────────

export function OrganizationForm({ action, org }: { action: Action; org?: Record<string, unknown> }) {
  const [state, formAction, pending] = useActionState(action, {});
  if (state.created) return <Created state={state} what="The HR contact sets the organization's password with the code below." addAnother="/organizations/new" />;

  const ctx: Ctx = { state, record: org ?? { plan: 'growth', seats: 50, sessionsPerMember: 6 } };
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel={org ? 'Save' : 'Add organization'}>
        <Section title="Organization">
          <Text ctx={ctx} name="name" label="Company name" required />
          <Text ctx={ctx} name="contactName" label="HR contact name" required />
          <Text ctx={ctx} name="email" label="Contact email (sign-in)" type="email" required />
        </Section>
        <Section title="Plan">
          <Select ctx={ctx} name="plan" label="Plan" required options={PLANS.map((p) => ({ value: p.id, label: `${p.name} · ${p.sessionsPerMember} sessions/member${p.maxSeats ? ` · up to ${p.maxSeats} seats` : ''}` }))} />
          <Text ctx={ctx} name="seats" label="Seats" type="number" required hint="Members who can be covered at the same time." />
          <Text ctx={ctx} name="sessionsPerMember" label="Covered sessions per member" type="number" required />
        </Section>
      </FormShell>
    </form>
  );
}

// ── Client account form ─────────────────────────────────────────────────────

export function AccountForm({ action, account }: { action: Action; account: Record<string, unknown> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const ctx: Ctx = { state, record: account };
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel="Save">
        <div className="grid gap-5 sm:grid-cols-2">
          <Text ctx={ctx} name="name" label="Name" required />
          <Text ctx={ctx} name="email" label="Email" type="email" required />
          <Text ctx={ctx} name="phone" label="Phone" type="tel" />
        </div>
      </FormShell>
    </form>
  );
}

// ── Organization members & providers ────────────────────────────────────────

export function AddMemberForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  const ctx: Ctx = { state: state.ok ? { nonce: state.nonce } : state, record: {}, prefix: 'member' };
  return (
    <form action={formAction} className="space-y-3">
      {state.message && <Notice tone={state.ok ? 'ok' : 'bad'}>{state.message}</Notice>}
      <div key={state.nonce ?? 0} className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
        <Text ctx={ctx} name="name" label="Name" required />
        <Text ctx={ctx} name="email" label="Work email" type="email" required />
        <Text ctx={ctx} name="department" label="Department" placeholder="Other" />
        <Button type="submit" disabled={pending} className="sm:mb-px">{pending ? 'Adding…' : 'Add member'}</Button>
      </div>
    </form>
  );
}

export function AddProviderForm({ action, available }: { action: Action; available: { id: string; name: string; title: string }[] }) {
  const [state, formAction, pending] = useActionState(action, {});
  if (!available.length) return <p className="text-sm text-muted">Every approved therapist is already in this network.</p>;
  return (
    <form action={formAction} className="space-y-2">
      <div key={state.nonce ?? 0} className="flex flex-wrap gap-2">
        <label htmlFor="proId" className="sr-only">Therapist</label>
        <select id="proId" name="proId" defaultValue="" className={cx(control, 'mt-0 w-auto min-w-0 flex-1 border-line')}>
          <option value="" disabled>Choose an approved therapist…</option>
          {available.map((p) => <option key={p.id} value={p.id}>{p.name}{p.title ? ` — ${p.title}` : ''}</option>)}
        </select>
        <Button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add'}</Button>
      </div>
      {state.message && !state.ok && <p className="text-xs text-bad">{state.message}</p>}
    </form>
  );
}
