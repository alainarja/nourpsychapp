import Link from 'next/link';
import { connection } from 'next/server';
import { reloadDemoData, switchDemoMode } from '@/app/actions/demo';
import { Badge, Button, Card, dateTime } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/session';
import { getModeInfo, isDemoMode } from '@/lib/db/client';

// Settings → Demo mode.
export async function DemoModeCard() {
  await requireAdmin();
  const { demo, changedAt, changedBy } = await getModeInfo();
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-ink">Demo mode</h3>
        {demo ? <Badge tone="warn">On: showing demo data</Badge> : <Badge tone="ok">Off: showing live data</Badge>}
      </div>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Demo mode switches the portal <strong>and the app</strong> to a separate set of made-up clients, therapists, sessions and products, so you can
        show the platform without real people’s data. Live data is kept apart and isn’t changed. While it’s on, app users are signed out of
        their real accounts, demo emails stay on the <Link href="/emails" className="text-navy hover:underline">Emails</Link> page, and
        sign-in codes are <code>123456</code>. Demo accounts use the password <code>demo123</code> (for example <code>bella@demo.com</code> or{' '}
        <code>nour@demo.com</code>).
      </p>
      {changedAt && (
        <p className="mt-2 text-xs text-muted">
          Last changed {dateTime(changedAt)}
          {changedBy ? ` by ${changedBy}` : ''}.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {demo ? (
          <>
            <form action={switchDemoMode}>
              <input type="hidden" name="demo" value="off" />
              <Button type="submit">Turn off and show live data</Button>
            </form>
            <form action={reloadDemoData}>
              <Button type="submit" variant="secondary">Reset demo data</Button>
            </form>
          </>
        ) : (
          <form action={switchDemoMode} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="demo" value="on" />
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" required className="h-4 w-4" />
              I understand app users will see demo data until it’s turned off
            </label>
            <Button type="submit" variant="secondary">Turn on demo mode</Button>
          </form>
        )}
      </div>
    </Card>
  );
}

// Banner at the top of every portal page while demo mode is on.
export async function DemoBanner() {
  await connection(); // read the switch per request, never at build time
  if (!(await isDemoMode())) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
      <span>
        <strong>Demo mode is on.</strong> You’re seeing demo data, and so is the app. Live data is unchanged.
      </span>
      <Link href="/settings#demo" className="font-medium underline">Turn off in Settings</Link>
    </div>
  );
}
