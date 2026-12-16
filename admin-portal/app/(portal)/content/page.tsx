import Link from 'next/link';
import { Suspense } from 'react';
import { Badge, Card, PageHeader, Skeleton } from '@/components/ui';
import { contentCounts } from '@/lib/admin/content';

export const metadata = { title: 'Content' };

export default function ContentPage() {
  return (
    <>
      <PageHeader title="Content" description="Texts and rules the app shows. Changes reach the app without a new release." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Sections />
      </Suspense>
    </>
  );
}

async function Sections() {
  const c = await contentCounts();
  const items = [
    { href: '/content/consents', title: 'Consents', text: 'Terms, privacy policy and other texts users accept. Versioned: publishing a new version keeps the old one on record.', count: `${c.consentDocuments} published`, badge: c.consentDrafts ? `${c.consentDrafts} draft${c.consentDrafts === 1 ? '' : 's'}` : null },
    { href: '/data/crisisLines', title: 'Crisis lines', text: 'Helplines on the “Get help now” screen, per country.', count: `${c.crisisLines} active` },
    { href: '/data/promoCodes', title: 'Promo codes', text: 'Discount codes for sessions and the marketplace.', count: `${c.promoCodes} active` },
    { href: '/data/assessmentDefinitions', title: 'Assessments', text: 'PHQ-9, GAD-7: questions, answers and score bands.', count: `${c.assessmentDefinitions} active` },
    { href: '/data/noteTemplates', title: 'Note templates', text: 'SOAP, DAP, BIRP and the drafting assistant’s letters and summaries.', count: `${c.noteTemplates} active` },
    { href: '/data/mirrorRules', title: 'Mirror replies', text: 'Topic rules for Mirror’s replies until the real AI arrives.', count: `${c.mirrorRules} active` },
    { href: '/settings', title: 'Settings', text: 'Fees and commission, default country, Mirror safety phrases, matching vocabulary and quiz wording.', count: null },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((i) => (
        <Link key={i.href} href={i.href}>
          <Card className="h-full p-4 transition-colors hover:border-tan">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium text-ink">{i.title}</span>
              {i.count && <span className="text-sm text-muted">{i.count}</span>}
            </div>
            <p className="mt-1 text-sm text-muted">{i.text}</p>
            {i.badge && <div className="mt-2"><Badge tone="warn">{i.badge}</Badge></div>}
          </Card>
        </Link>
      ))}
    </div>
  );
}
