import Link from 'next/link';
import { Suspense } from 'react';
import { saveMatchingSettings, saveMirrorSettings, savePlatformSettings, testMirror } from '@/app/actions/content';
import { MatchingSettingsForm, MirrorSettingsForm, MirrorTester, PlatformSettingsForm } from '@/components/content-forms';
import { DemoModeCard } from '@/components/demo-mode';
import { HistoryCard } from '@/components/people-ui';
import { Card, PageHeader, Skeleton } from '@/components/ui';
import { loadSettings } from '@/lib/admin/content';
import { listRecords } from '@/lib/admin/data';
import { optionLines } from '@/lib/content/forms';

export const metadata = { title: 'Settings' };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Platform-wide values the app reads at start-up." />
      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Sections">
        {[['#platform', 'Fees & defaults'], ['#mirror', 'Mirror safety'], ['#matching', 'Matching'], ['#demo', 'Demo mode']].map(([href, label]) => (
          <a key={href} href={href} className="rounded-full border border-line bg-surface px-3 py-1 text-ink hover:border-tan">{label}</a>
        ))}
      </nav>
      <Suspense fallback={<Skeleton className="h-[48rem]" />}>
        <Sections />
      </Suspense>
      <section id="demo" className="mt-10 scroll-mt-6">
        <h2 className="mb-3 text-lg font-semibold text-ink">Demo mode</h2>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <DemoModeCard />
        </Suspense>
      </section>
    </>
  );
}

async function Sections() {
  const [{ platform, mirror, matching }, rules] = await Promise.all([loadSettings(), listRecords('mirrorRules', { page: 1, sort: 'order' })]);
  const ruleLabels = Object.fromEntries(rules.items.map((r) => [String(r.id), String(r.label)]));
  return (
    <div className="space-y-10">
      <section id="platform" className="scroll-mt-6">
        <h2 className="mb-3 text-lg font-semibold text-ink">Fees &amp; defaults</h2>
        <Card className="p-5"><PlatformSettingsForm action={savePlatformSettings} settings={platform} /></Card>
      </section>

      <section id="mirror" className="scroll-mt-6">
        <h2 className="text-lg font-semibold text-ink">Mirror safety</h2>
        <p className="mb-3 text-sm text-muted">
          Crisis handling runs before every other reply. Topic replies are edited under <Link href="/data/mirrorRules" className="text-navy hover:underline">Content → Mirror replies</Link>.
        </p>
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <Card className="p-5"><MirrorSettingsForm action={saveMirrorSettings} settings={mirror} /></Card>
          <Card className="h-fit p-4">
            <h3 className="mb-2 font-semibold text-ink">Try a message</h3>
            <MirrorTester action={testMirror} ruleLabels={ruleLabels} />
          </Card>
        </div>
      </section>

      <section id="matching" className="scroll-mt-6">
        <h2 className="mb-3 text-lg font-semibold text-ink">Matching</h2>
        <Card className="p-5">
          <MatchingSettingsForm
            action={saveMatchingSettings}
            settings={matching}
            optionText={{ modalities: optionLines(matching.modalities), ageGroups: optionLines(matching.ageGroups) }}
          />
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <HistoryCard collection="settings" recordId="platform" />
        <HistoryCard collection="settings" recordId="mirror" />
        <HistoryCard collection="settings" recordId="matching" />
      </section>
    </div>
  );
}
