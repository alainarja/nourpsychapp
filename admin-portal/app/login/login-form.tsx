'use client';

import { useActionState } from 'react';
import { signIn, type SignInState } from '@/app/actions/auth';
import { Button, Notice } from '@/components/ui';

const input = 'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink outline-none focus:border-navy focus:ring-2 focus:ring-navy-soft';

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? '/'} />
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <label className="block text-sm font-medium text-ink">
        Email
        <input name="email" type="email" autoComplete="username" required defaultValue={state.email} className={input} autoFocus />
      </label>
      <label className="block text-sm font-medium text-ink">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={input} />
      </label>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
