import Link from 'next/link';
import { Suspense } from 'react';
import { broadcastAction } from '@/app/actions/operations';
import { BroadcastForm } from '@/components/ops-forms';
import { Badge, Card, dateTime, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { broadcastPage } from '@/lib/admin/operations';

export const metadata = { title: 'Notifications' };

const AUDIENCE: Record<string, string> = { all: 'Everyone', client: 'All clients', pro: 'All therapists', org: 'All organization accounts', organization: 'Members of', user: 'One person:' };

export default function NotificationsPage() {
  return (
    <>
      <PageHeader title="Notifications" description="Send an in-app notification (and optionally an email) to a group or one person." actions={<Link href="/data/messageTemplates" className="text-sm text-navy hover:underline">Edit templates</Link>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const { orgs, templates, history, counts } = await broadcastPage();
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
      <Card className="p-5"><BroadcastForm action={broadcastAction} orgs={orgs} templates={templates} counts={counts} /></Card>
      <Card className="h-fit">
        <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">Sent</h2>
        {history.length === 0 ? <EmptyState title="Nothing sent yet" /> : (
          <ul className="divide-y divide-line">
            {history.map((b) => (
              <li key={b.id} className="px-4 py-3 text-sm">
                <div className="font-medium text-ink">{b.title}</div>
                <p className="line-clamp-2 text-muted">{b.body}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{AUDIENCE[b.audience]} {b.targetName ?? ''}</span>·<span>{b.recipients} received</span>{b.email && <Badge>+ email</Badge>}·<span>{dateTime(b.createdAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
