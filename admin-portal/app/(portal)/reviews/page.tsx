import Link from 'next/link';
import { Suspense } from 'react';
import { editReplyAction, hideReviewAction, restoreReviewAction } from '@/app/actions/operations';
import { InlineForm } from '@/components/ops-forms';
import { ActionButton } from '@/components/people-forms';
import { one, SearchBox, type Search } from '@/components/people-ui';
import { Badge, Card, EmptyState, PageHeader, shortDate, Skeleton } from '@/components/ui';
import { listReviews } from '@/lib/admin/operations';

export const metadata = { title: 'Reviews' };

export default function ReviewsPage({ searchParams }: PageProps<'/reviews'>) {
  return (
    <>
      <PageHeader title="Reviews" description="Client reviews of therapists. Hiding a review removes it from the profile and recalculates the rating." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const visibility = one(sp.visibility);
  const rating = one(sp.rating);
  const q = one(sp.q);
  const items = await listReviews({ visibility, rating, q });
  const href = (changes: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ visibility, rating, q, ...changes }).filter(([, v]) => v));
    return `/reviews${p.size ? `?${p}` : ''}`;
  };
  const pill = (active: boolean) => (active ? 'rounded-lg bg-navy-soft px-2.5 py-1 font-medium text-navy' : 'rounded-lg px-2.5 py-1 text-muted hover:text-ink');
  return (
    <>
      <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
        <SearchBox action="/reviews" q={q} placeholder="Text, therapist or client" hidden={{ visibility, rating }} />
        <div className="flex flex-wrap gap-1 text-sm">
          {[['', 'All'], ['visible', 'Visible'], ['hidden', 'Hidden']].map(([v, l]) => <Link key={v} href={href({ visibility: v })} className={pill(visibility === v)}>{l}</Link>)}
          <span className="mx-1 border-l border-line" />
          {['', '1', '2', '3', '4', '5'].map((v) => <Link key={v} href={href({ rating: v })} className={pill(rating === v)}>{v ? `${v}★` : 'Any'}</Link>)}
        </div>
      </Card>
      {items.length === 0 ? <Card><EmptyState title="No reviews here" /></Card> : (
        <div className="space-y-3">
          {items.map((r) => (
            <Card key={r.id} className={r.hidden ? 'p-4 opacity-80' : 'p-4'}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold text-ink" aria-label={`${r.rating} stars`}>{'★'.repeat(r.rating)}<span className="text-line">{'★'.repeat(5 - r.rating)}</span></span>
                <span className="text-ink">for <Link href={`/therapists/${r.proId}`} className="text-navy hover:underline">{r.pro?.name ?? 'Deleted'}</Link></span>
                <span className="text-muted">by {r.client ? <Link href={`/clients/${r.clientId}`} className="hover:underline">{r.client.name}</Link> : 'deleted account'}{r.anonymous && ' (shown as anonymous)'}</span>
                <span className="text-muted">· {shortDate(r.createdAt)}</span>
                {r.hidden && <Badge tone="bad">Hidden</Badge>}
                {r.reported && <Link href="/reports"><Badge tone="warn">Reported</Badge></Link>}
              </div>
              <p className="mt-2 text-sm text-ink">{r.text || <span className="text-muted">No comment</span>}</p>
              {r.hidden && r.hiddenReason && <p className="mt-1 text-xs text-bad">Hidden: {r.hiddenReason}</p>}
              {r.reply && <div className="mt-2 rounded-lg bg-page p-3 text-sm"><span className="text-xs font-medium text-muted">Therapist’s reply{r.replyEditedBy && ' (edited by an admin)'}</span><p className="text-ink">{r.reply}</p></div>}
              <div className="mt-3 flex flex-wrap items-start gap-2">
                {r.hidden
                  ? <ActionButton action={restoreReviewAction.bind(null, r.id)}>Show again</ActionButton>
                  : <InlineForm prefix={`hide-${r.id}`} label="Hide…" submitVariant="danger" submitLabel="Hide review" action={hideReviewAction.bind(null, r.id)}
                      fields={[{ name: 'reason', label: 'Why (kept in the history, not shown to anyone)', textarea: true, required: true }]} />}
                <InlineForm prefix={`reply-${r.id}`} label={r.reply ? 'Edit reply…' : 'Add reply…'} variant="ghost" submitLabel="Save reply" action={editReplyAction.bind(null, r.id)}
                  fields={[{ name: 'reply', label: 'Reply shown under the review', textarea: true, defaultValue: r.reply ?? '', hint: 'Empty removes the reply. Normally the therapist writes it; edit only to remove something inappropriate.' }]} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
