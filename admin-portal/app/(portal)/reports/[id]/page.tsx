import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { closeReportAction } from '@/app/actions/operations';
import { CloseReportForm } from '@/components/ops-forms';
import { HistoryCard } from '@/components/people-ui';
import { Badge, Card, dateTime, Notice, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { getReport } from '@/lib/admin/operations';

export const metadata = { title: 'Report' };

const TYPE: Record<string, string> = { review: 'Review', user: 'Account', message: 'Message', product: 'Product' };
const ACTION: Record<string, string> = { none: 'No action', review_hidden: 'Review hidden', user_suspended: 'Account suspended', product_hidden: 'Product unlisted', message_removed: 'Message removed' };

export default function ReportPage({ params }: PageProps<'/reports/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: Promise<{ id: string }> }) {
  const data = await getReport((await params).id);
  if (!data) notFound();
  const { report: r, target, reporter, resolver, others, actions } = data;
  return (
    <>
      <PageHeader
        title={r.reason}
        description={<span className="inline-flex flex-wrap items-center gap-2"><Badge tone="navy">{TYPE[r.type]}</Badge> reported by {reporter?.name ?? 'a deleted account'} · {dateTime(r.createdAt)} <Badge tone={r.status === 'open' ? 'warn' : toneFor(r.status)}>{r.status}</Badge></span>}
        back={{ href: '/reports', label: 'Reports' }}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <h2 className="mb-2 font-semibold text-ink">What was reported</h2>
            {target ? (
              <>
                <p className="text-sm font-medium text-ink">{target.title}</p>
                <blockquote className="mt-2 border-l-2 border-tan pl-3 text-sm whitespace-pre-wrap text-ink">{target.text || '—'}</blockquote>
                <p className="mt-2 text-sm text-muted">By {target.by}{target.hidden && <> · <Badge tone="bad">{r.type === 'user' ? 'Suspended' : 'Already hidden'}</Badge></>}</p>
                <Link href={target.href} className="mt-3 inline-block text-sm text-navy hover:underline">Open {r.type === 'user' ? 'the account' : r.type === 'message' ? 'the sender’s account' : `the ${r.type}`} →</Link>
              </>
            ) : <Notice>The reported item has since been deleted.</Notice>}
            {others > 0 && <p className="mt-3 text-sm text-warn">Reported {others} other time{others === 1 ? '' : 's'} too.</p>}
          </Card>
          <Card className="p-5">
            {r.status === 'open' ? (
              <>
                <h2 className="mb-3 font-semibold text-ink">Decision</h2>
                <CloseReportForm action={closeReportAction.bind(null, r.id)} actions={target ? actions : ['none']} />
              </>
            ) : (
              <>
                <h2 className="mb-2 font-semibold text-ink">{r.status === 'resolved' ? 'Resolved' : 'Dismissed'}</h2>
                <p className="text-sm text-ink">{r.resolution}</p>
                <p className="mt-1 text-sm text-muted">{ACTION[r.actionTaken ?? 'none']} · {resolver?.name ?? 'Admin'} · {r.resolvedAt && dateTime(r.resolvedAt)}</p>
              </>
            )}
          </Card>
        </div>
        <HistoryCard collection="reports" recordId={r.id} />
      </div>
    </>
  );
}
