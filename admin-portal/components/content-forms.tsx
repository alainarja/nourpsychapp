'use client';

import { useActionState, useState } from 'react';
import { Chips, current, ErrorText, FormShell, Label, Section, Text, control, type Action, type Ctx } from './people-forms';
import { Badge, Button, Notice, cx } from './ui';

const ROLE_OPTIONS = [
  { value: 'client', label: 'Clients' },
  { value: 'pro', label: 'Therapists' },
  { value: 'org', label: 'Organizations' },
  { value: 'admin', label: 'Admins' },
];

// Textarea with a hint, for list-like settings.
function Area({ ctx, name, label, rows = 6, hint, mono, dir }: { ctx: Ctx; name: string; label: string; rows?: number; hint?: string; mono?: boolean; dir?: 'rtl' }) {
  const id = `${ctx.prefix ?? 'f'}-${name}`;
  return (
    <div className="sm:col-span-2">
      <Label htmlFor={id}>{label}</Label>
      <textarea
        id={id} name={name} rows={rows} dir={dir} defaultValue={current(ctx, name)}
        className={cx(control, ctx.state.errors?.[name] ? 'border-bad' : 'border-line', mono && 'font-mono text-xs')}
      />
      <ErrorText ctx={ctx} name={name} hint={hint} />
    </div>
  );
}

function Checkbox({ ctx, name, label, hint }: { ctx: Ctx; name: string; label: string; hint?: string }) {
  const submitted = ctx.state.submitted?.[name];
  const checked = submitted ? submitted.at(-1) === 'true' : ctx.record[name] === true;
  return (
    <div className="sm:col-span-2">
      <input type="hidden" name={name} value="false" />
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name={name} value="true" defaultChecked={checked} className="mt-0.5 size-4 accent-navy" />
        <span>{label}{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
      </label>
    </div>
  );
}

// ── Consents ────────────────────────────────────────────────────────────────

function ConsentFields({ ctx, isNew }: { ctx: Ctx; isNew?: boolean }) {
  return (
    <>
      <Section title="Document">
        {isNew && <Text ctx={ctx} name="key" label="Key" required hint="Stored with each user's answer (e.g. cookies). Can't be changed later." />}
        <Chips ctx={ctx} name="roles" label="Shown to" required options={ROLE_OPTIONS} />
        <Checkbox ctx={ctx} name="required" label="Required" hint="Users must accept it to use the app. Optional items can be switched on and off in privacy settings." />
      </Section>
      <Section title="English">
        <Text ctx={ctx} name="title" label="Title" required wide />
        <Area ctx={ctx} name="summary" label="Summary (shown on the consent screen) *" rows={3} />
        <Area ctx={ctx} name="body" label="Full text" rows={10} hint="Optional. Shown when the user taps “Read more”." />
      </Section>
      <Section title="Arabic">
        <div className="sm:col-span-2" dir="rtl"><Text ctx={ctx} name="titleAr" label="العنوان" wide /></div>
        <Area ctx={ctx} name="summaryAr" label="الملخص" rows={3} dir="rtl" />
        <Area ctx={ctx} name="bodyAr" label="النص الكامل" rows={10} dir="rtl" />
      </Section>
      <Section title="Change note">
        <Text ctx={ctx} name="changeNote" label="What changed in this version" wide hint="Kept in the version history. Required to publish an update." />
      </Section>
    </>
  );
}

export function ConsentDraftForm({ action, draft }: { action: Action; draft: Record<string, unknown> }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel="Save draft">
        <ConsentFields ctx={{ state, record: draft }} />
      </FormShell>
    </form>
  );
}

export function NewConsentForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel="Create draft">
        <ConsentFields ctx={{ state, record: { required: true, roles: ['client'] } }} isNew />
      </FormShell>
    </form>
  );
}

export function PublishConsentForm({ action, version, isUpdate }: { action: Action; version: number; isUpdate: boolean }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [confirming, setConfirming] = useState(false);
  if (state.ok) return <Notice tone="ok">{state.message}</Notice>;
  return (
    <form action={formAction} className="space-y-3">
      {state.message && <Notice tone="bad">{state.message}{state.errors?.changeNote && ' Add a change note in the form and save the draft first.'}</Notice>}
      {isUpdate && (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="requiresReacceptance" value="true" className="mt-0.5 size-4 accent-navy" />
          <span>Ask everyone to accept again<span className="block text-xs text-muted">For material changes. Users who accepted an older version see the consent screen on their next visit.</span></span>
        </label>
      )}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink">Publish version {version}? It can’t be edited afterwards.</span>
          <Button type="submit" disabled={pending}>{pending ? 'Publishing…' : 'Publish'}</Button>
          <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      ) : (
        <Button type="button" onClick={() => setConfirming(true)}>Publish version {version}</Button>
      )}
    </form>
  );
}

// ── Settings ────────────────────────────────────────────────────────────────

export function PlatformSettingsForm({ action, settings }: { action: Action; settings: Record<string, unknown> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const ctx: Ctx = {
    state, prefix: 'platform',
    record: { ...settings, commissionPercent: percentText(settings.marketplaceCommissionRate), sessionCommissionPercent: percentText(settings.sessionCommissionRate) },
  };
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel="Save">
        <div className="grid gap-5 sm:grid-cols-2">
          <Text ctx={ctx} name="currency" label="Currency" required hint="Three-letter code, e.g. USD" />
          <Text ctx={ctx} name="platformFee" label="Platform fee per checkout" type="number" required hint="Added to every session and marketplace checkout. 0 = no fee." />
          <Text ctx={ctx} name="sessionCommissionPercent" label="Default session commission (%)" type="number" hint="Taken from each session a therapist is paid for. Leave empty while undecided." />
          <Text ctx={ctx} name="commissionPercent" label="Default marketplace commission (%)" type="number" hint="Taken from marketplace sales. Leave empty while undecided: therapists see “to be confirmed”. A therapist can have their own rates (on their page)." />
          <Text ctx={ctx} name="defaultCountry" label="Default country" required hint="Whose crisis lines to show when the user's country is unknown (two letters, e.g. LB)." />
          <Text ctx={ctx} name="supportEmail" label="Support email" type="email" required />
        </div>
      </FormShell>
    </form>
  );
}

export function MirrorSettingsForm({ action, settings }: { action: Action; settings: Record<string, unknown> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const s = settings as { crisisPatterns: string[]; quickPrompts: string[]; fallbacks: string[]; crisisReply: string };
  const ctx: Ctx = {
    state, prefix: 'mirror',
    record: { crisisPatterns: s.crisisPatterns.join('\n'), quickPrompts: s.quickPrompts.join('\n'), fallbacks: s.fallbacks.join('\n---\n'), crisisReply: s.crisisReply },
  };
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel="Save">
        <div className="grid gap-5 sm:grid-cols-2">
          <Area ctx={ctx} name="crisisPatterns" label="Crisis phrases *" rows={10} mono hint="One pattern per line, matched anywhere in the message, ignoring case. Any match shows the crisis reply and the “Get help now” button, before any other rule. Be careful when removing lines." />
          <Area ctx={ctx} name="crisisReply" label="Crisis reply *" rows={5} />
          <Area ctx={ctx} name="quickPrompts" label="Quick prompts" rows={5} hint="Suggestion chips under the chat box, one per line." />
          <Area ctx={ctx} name="fallbacks" label="Fallback replies *" rows={8} hint="Used when no rule matches; one is picked at random. Separate them with a line containing only ---." />
        </div>
      </FormShell>
    </form>
  );
}

export const percentText = (rate: unknown) => (typeof rate === 'number' ? String(Math.round(rate * 10000) / 100) : '');

export function CommissionForm({ action, therapist, defaults }: { action: Action; therapist: Record<string, unknown>; defaults: { session: number | null; marketplace: number | null } }) {
  const [state, formAction, pending] = useActionState(action, {});
  const ctx: Ctx = {
    state, prefix: 'commission',
    record: { sessionCommissionPercent: percentText(therapist.sessionCommissionRate), marketplaceCommissionPercent: percentText(therapist.marketplaceCommissionRate) },
  };
  const def = (r: number | null) => (r === null ? 'not decided yet' : `${percentText(r)}%`);
  return (
    <form action={formAction} className="space-y-4">
      <FormShell state={state} pending={pending} submitLabel="Save rates">
        <div className="grid gap-4">
          <Text ctx={ctx} name="sessionCommissionPercent" label="Sessions (%)" type="number" hint={`Empty = default (${def(defaults.session)})`} />
          <Text ctx={ctx} name="marketplaceCommissionPercent" label="Marketplace (%)" type="number" hint={`Empty = default (${def(defaults.marketplace)})`} />
        </div>
      </FormShell>
    </form>
  );
}

type MirrorResult = { text: string; crisis?: boolean; ruleId?: string; fallback?: boolean };

export function MirrorTester({ action, ruleLabels }: { action: Action; ruleLabels: Record<string, string> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const result = state.result as MirrorResult | undefined;
  return (
    <form action={formAction} className="space-y-3">
      <div className="flex gap-2">
        <label htmlFor="mirror-test" className="sr-only">Test message</label>
        <input id="mirror-test" name="message" defaultValue={state.submitted?.message?.[0]} placeholder="Type a message a client might send…" className={cx(control, 'mt-0 border-line')} />
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? 'Testing…' : 'Test'}</Button>
      </div>
      {state.message && !state.ok && <p className="text-sm text-bad">{state.message}</p>}
      {result && (
        <div className="rounded-xl bg-page p-3 text-sm">
          <div className="mb-2">
            {result.crisis ? <Badge tone="bad">Crisis reply + Get help now</Badge>
              : result.fallback ? <Badge>No rule matched: fallback</Badge>
              : <Badge tone="navy">Rule: {ruleLabels[result.ruleId ?? ''] ?? result.ruleId}</Badge>}
          </div>
          <p className="whitespace-pre-wrap text-ink">{result.text}</p>
        </div>
      )}
      <p className="text-xs text-muted">Uses the saved settings and rules. The client’s name is shown as “Sam”.</p>
    </form>
  );
}

export function MatchingSettingsForm({ action, settings, optionText }: {
  action: Action;
  settings: { specialties: string[]; services: string[]; languages: string[]; questions: { key: string; title: string; hint?: string }[] };
  optionText: { modalities: string; ageGroups: string };
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const record: Record<string, unknown> = {
    specialties: settings.specialties.join('\n'), services: settings.services.join('\n'), languages: settings.languages.join('\n'), ...optionText,
  };
  for (const q of settings.questions) {
    record[`q_${q.key}_title`] = q.title;
    record[`q_${q.key}_hint`] = q.hint ?? '';
  }
  const ctx: Ctx = { state, record, prefix: 'matching' };
  return (
    <form action={formAction} className="space-y-6">
      <FormShell state={state} pending={pending} submitLabel="Save">
        <Notice>
          These lists are the answers in the Find My Match quiz <em>and</em> the choices on therapist profiles, so a match always means the same thing on both sides.
          Renaming a value is like removing it: values still used by a therapist can’t be removed.
        </Notice>
        <div className="grid gap-5 sm:grid-cols-2">
          <Area ctx={ctx} name="specialties" label="Specialties *" rows={12} hint="One per line." />
          <Area ctx={ctx} name="services" label="Services *" rows={7} hint="One per line." />
          <Area ctx={ctx} name="languages" label="Languages *" rows={5} hint="One per line." />
          <Area ctx={ctx} name="modalities" label="Approaches *" rows={6} mono hint="One per line: value | label | short description" />
          <Area ctx={ctx} name="ageGroups" label="Age groups *" rows={6} mono hint="One per line: value | label" />
        </div>
        <Section title="Quiz questions">
          {settings.questions.map((q) => (
            <div key={q.key} className="grid gap-3 sm:col-span-2 sm:grid-cols-[2fr_1fr]">
              <input type="hidden" name="questionKey" value={q.key} />
              <Text ctx={ctx} name={`q_${q.key}_title`} label={`Question: ${q.key}`} required />
              <Text ctx={ctx} name={`q_${q.key}_hint`} label="Hint" />
            </div>
          ))}
        </Section>
      </FormShell>
    </form>
  );
}
