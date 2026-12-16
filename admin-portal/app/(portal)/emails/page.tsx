import Link from 'next/link';
import { Suspense } from 'react';
import { Pager, Table } from '@/components/people-ui';
import { Badge, Card, dateTime, EmptyState, Notice, PageHeader, Skeleton } from '@/components/ui';
import { listEmails } from '@/lib/admin/content';

export const metadata = { title: 'Emails' };

const TONE = { sent: 'ok', logged: 'neutral', failed: 'bad' } as const;
const LABEL = { sent: 'Sent', logged: 'Dev outbox', failed: 'Failed' } as const;

export default function EmailsPage({ searchParams }: PageProps<'/emails'>) {
  return (
    <>
      <PageHeader title="Emails" description="Every email the platform sent in the last 90 days (setup codes, approvals, refunds …)." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { items, total, pageSize, mode } = await listEmails(page);
  return (
    <div className="space-y-4">
      {mode === 'outbox'
        ? <Notice>Email sending is off here (no <code>RESEND_API_KEY</code>). Emails are kept below instead, so you can read them. Nothing is delivered.</Notice>
        : <Notice tone="ok">Sending through Resend. Message bodies are not stored.</Notice>}
      <Card>
        {items.length === 0 ? <EmptyState title="No emails yet" /> : (
          <Table head={['When', 'To', 'Subject', 'Type', 'Status']}>
            {items.map((e) => (
              <tr key={e.id} className="hover:bg-page">
                <td className="px-4 py-3 whitespace-nowrap text-muted">{dateTime(e.at.toISOString())}</td>
                <td className="px-4 py-3 text-ink">{e.to}</td>
                <td className="px-4 py-3">
                  {e.status === 'logged' ? <Link href={`/emails/${e.id}`} className="text-ink hover:text-navy hover:underline">{e.subject}</Link> : <span className="text-ink">{e.subject}</span>}
                  {e.error && <div className="text-xs text-bad">{e.error}</div>}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-muted">{e.tag}</td>
                <td className="px-4 py-3"><Badge tone={TONE[e.status]}>{LABEL[e.status]}</Badge></td>
              </tr>
            ))}
          </Table>
        )}
        <Pager page={page} pageSize={pageSize} total={total} href={(p) => `/emails?page=${p}`} />
      </Card>
    </div>
  );
}
