'use client';

import { useActionState, useState } from 'react';
import type { ActionState } from '@/lib/admin/run-action';
import { control, type Action } from './people-forms';
import { Button, Notice, cx } from './ui';

type Field = {
  name: string; label: string; type?: string; placeholder?: string; defaultValue?: string; required?: boolean;
  textarea?: boolean; hint?: string; min?: string; step?: string; options?: { value: string; label: string }[];
};
type Check = { name: string; label: string; hint?: string; defaultChecked?: boolean };
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

function FieldInput({ f, state, prefix }: { f: Field; state: ActionState; prefix: string }) {
  const id = `${prefix}-${f.name}`;
  const error = state.errors?.[f.name];
  const value = state.submitted?.[f.name]?.[0] ?? f.defaultValue;
  const cls = cx(control, error ? 'border-bad' : 'border-line');
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-ink">{f.label}{f.required && <span className="text-bad"> *</span>}</label>
      {f.options
        ? <select id={id} name={f.name} defaultValue={value} className={cls}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : f.textarea
        ? <textarea id={id} name={f.name} rows={3} placeholder={f.placeholder} defaultValue={value} className={cls} />
        : <input id={id} name={f.name} type={f.type ?? 'text'} placeholder={f.placeholder} defaultValue={value} min={f.min} step={f.step ?? (f.type === 'number' ? 'any' : undefined)} className={cls} />}
      {error ? <p className="mt-1 text-xs text-bad">{error}</p> : f.hint ? <p className="mt-1 text-xs text-muted">{f.hint}</p> : null}
    </div>
  );
}

// A button that opens a small form (reason, amount, date …) and closes on success.
export function InlineForm({ action, label, submitLabel, fields = [], checks = [], intro, variant = 'secondary', submitVariant = 'primary', prefix }: {
  action: Action; label: string; submitLabel: string; fields?: Field[]; checks?: Check[]; intro?: string;
  variant?: Variant; submitVariant?: Variant; prefix: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, {});
  if (state.ok && !open) return <Notice tone="ok">{state.message}</Notice>;
  if (!open || state.ok) {
    return (
      <span className="inline-flex flex-col gap-2">
        {state.ok && <Notice tone="ok">{state.message}</Notice>}
        <Button type="button" variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      </span>
    );
  }
  return (
    <form action={formAction} className="w-full space-y-3 rounded-xl border border-line bg-page p-3">
      {intro && <p className="text-sm text-muted">{intro}</p>}
      <div key={state.nonce ?? 0} className="space-y-3">
        {fields.map((f) => <FieldInput key={f.name} f={f} state={state} prefix={prefix} />)}
        {checks.map((c) => {
          const submitted = state.submitted?.[c.name];
          return (
            <label key={c.name} className="flex items-start gap-2 text-sm text-ink">
              <input type="hidden" name={c.name} value="false" />
              <input type="checkbox" name={c.name} value="true" defaultChecked={submitted ? submitted.at(-1) === 'true' : c.defaultChecked} className="mt-0.5 size-4 accent-navy" />
              <span>{c.label}{c.hint && <span className="block text-xs text-muted">{c.hint}</span>}</span>
            </label>
          );
        })}
      </div>
      {state.message && !state.ok && <p className="text-sm text-bad">{state.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant={submitVariant} disabled={pending}>{pending ? 'Working…' : submitLabel}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

// ── Reports ─────────────────────────────────────────────────────────────────

const ACTION_LABEL: Record<string, string> = {
  none: 'No action on the content',
  review_hidden: 'Hide the review',
  user_suspended: 'Suspend the account',
  product_hidden: 'Unlist the product (seller must make changes)',
  message_removed: 'Remove the message text',
};

export function CloseReportForm({ action, actions }: { action: Action; actions: string[] }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [outcome, setOutcome] = useState(state.submitted?.outcome?.[0] ?? 'resolved');
  if (state.ok) return <Notice tone="ok">{state.message}</Notice>;
  return (
    <form action={formAction} className="space-y-4">
      {state.message && <Notice tone="bad">{state.message}</Notice>}
      <fieldset>
        <legend className="text-sm font-medium text-ink">Outcome</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {[['resolved', 'Take action / resolve'], ['dismissed', 'Dismiss: nothing wrong']].map(([v, l]) => (
            <label key={v} className="cursor-pointer">
              <input type="radio" name="outcome" value={v} checked={outcome === v} onChange={() => setOutcome(v)} className="peer sr-only" />
              <span className="inline-block rounded-full border border-line px-3 py-1 text-sm text-ink peer-checked:border-navy peer-checked:bg-navy peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-navy">{l}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {outcome === 'resolved' && (
        <div>
          <label htmlFor="report-action" className="text-sm font-medium text-ink">Action</label>
          <select id="report-action" name="action" defaultValue={state.submitted?.action?.[0] ?? actions.find((a) => a !== 'none') ?? 'none'} className={cx(control, state.errors?.action ? 'border-bad' : 'border-line')}>
            {actions.map((a) => <option key={a} value={a}>{ACTION_LABEL[a] ?? a}</option>)}
          </select>
          {state.errors?.action && <p className="mt-1 text-xs text-bad">{state.errors.action}</p>}
        </div>
      )}
      <div>
        <label htmlFor="report-note" className="text-sm font-medium text-ink">Note for the record<span className="text-bad"> *</span></label>
        <textarea id="report-note" name="note" rows={3} defaultValue={state.submitted?.note?.[0]} placeholder="What you checked and why you decided this" className={cx(control, state.errors?.note ? 'border-bad' : 'border-line')} />
        {state.errors?.note && <p className="mt-1 text-xs text-bad">{state.errors.note}</p>}
        <p className="mt-1 text-xs text-muted">The reporter only sees that the report was reviewed, not this note.</p>
      </div>
      <Button type="submit" variant={outcome === 'resolved' ? 'danger' : 'primary'} disabled={pending}>{pending ? 'Working…' : outcome === 'resolved' ? 'Resolve' : 'Dismiss'}</Button>
    </form>
  );
}

// ── Broadcast ───────────────────────────────────────────────────────────────

type Template = { id: string; name: string; title: string; body: string; link: string };

export function BroadcastForm({ action, orgs, templates, counts }: {
  action: Action; orgs: { id: string; name: string }[]; templates: Template[]; counts: Record<'client' | 'pro' | 'org', number>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const sub = (n: string) => state.submitted?.[n]?.[0];
  const [audience, setAudience] = useState(sub('audience') ?? 'client');
  const [draft, setDraft] = useState({ title: sub('title') ?? '', body: sub('body') ?? '', link: sub('link') ?? '' });
  const [confirming, setConfirming] = useState(false);
  const field = (n: string) => cx(control, state.errors?.[n] ? 'border-bad' : 'border-line');
  const err = (n: string) => state.errors?.[n] && <p className="mt-1 text-xs text-bad">{state.errors[n]}</p>;
  const audiences: [string, string][] = [
    ['client', `All clients (${counts.client})`], ['pro', `All therapists (${counts.pro})`], ['org', `All organization accounts (${counts.org})`],
    ['all', `Everyone (${counts.client + counts.pro + counts.org})`], ['organization', 'Members of one organization'], ['user', 'One person'],
  ];
  const big = audience === 'all' || audience === 'client' || audience === 'pro' || audience === 'org';

  return (
    <form action={formAction} className="space-y-5" onSubmit={() => setConfirming(false)}>
      {state.message && <Notice tone={state.ok ? 'ok' : 'bad'}>{state.message}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="b-audience" className="text-sm font-medium text-ink">Send to</label>
          <select id="b-audience" name="audience" value={audience} onChange={(e) => setAudience(e.target.value)} className={field('audience')}>
            {audiences.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {err('audience')}
        </div>
        {audience === 'organization' && (
          <div>
            <label htmlFor="b-org" className="text-sm font-medium text-ink">Organization</label>
            <select id="b-org" name="orgId" defaultValue={sub('orgId')} className={field('targetId')}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted">Active members who joined from the app.</p>
            {err('targetId')}
          </div>
        )}
        {audience === 'user' && (
          <div>
            <label htmlFor="b-user" className="text-sm font-medium text-ink">Their email</label>
            <input id="b-user" name="userEmail" type="email" defaultValue={sub('userEmail')} className={field('userEmail')} />
            {err('userEmail')}
          </div>
        )}
      </div>
      {templates.length > 0 && (
        <div>
          <label htmlFor="b-template" className="text-sm font-medium text-ink">Start from a template</label>
          <select id="b-template" defaultValue="" className={cx(control, 'border-line')} onChange={(e) => {
            const t = templates.find((x) => x.id === e.target.value);
            if (t) setDraft({ title: t.title, body: t.body, link: t.link });
          }}>
            <option value="">—</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="b-title" className="text-sm font-medium text-ink">Title<span className="text-bad"> *</span></label>
        <input id="b-title" name="title" maxLength={80} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={field('title')} />
        {err('title')}
      </div>
      <div>
        <label htmlFor="b-body" className="text-sm font-medium text-ink">Message<span className="text-bad"> *</span></label>
        <textarea id="b-body" name="body" rows={4} maxLength={500} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} className={field('body')} />
        {err('body') ?? <p className="mt-1 text-xs text-muted">{draft.body.length}/500 · {'{{name}}'} becomes the person’s first name.</p>}
      </div>
      <div>
        <label htmlFor="b-link" className="text-sm font-medium text-ink">Opens in the app (optional)</label>
        <input id="b-link" name="link" placeholder="/client/therapy" value={draft.link} onChange={(e) => setDraft({ ...draft, link: e.target.value })} className={field('link')} />
        {err('link')}
      </div>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="hidden" name="email" value="false" />
        <input type="checkbox" name="email" value="true" defaultChecked={sub('email') === 'true'} className="mt-0.5 size-4 accent-navy" />
        <span>Also send by email<span className="block text-xs text-muted">Only for important news: people expect few emails.</span></span>
      </label>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {big && !confirming ? (
          <Button type="button" onClick={() => setConfirming(true)}>Send…</Button>
        ) : (
          <>
            {big && <span className="text-sm text-ink">Send to {audiences.find(([v]) => v === audience)?.[1]}? This can’t be undone.</span>}
            <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send'}</Button>
            {big && <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>}
          </>
        )}
      </div>
    </form>
  );
}
