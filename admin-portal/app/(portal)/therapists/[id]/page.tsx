import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { approve, reject, saveCommission, saveTherapist } from '@/app/actions/people';
import { CommissionForm } from '@/components/content-forms';
import { ActionButton, ReasonAction, TherapistForm } from '@/components/people-forms';
import { AccountBadges, AccountCard, HistoryCard, Stats, VerificationBadge } from '@/components/people-ui';
import { Badge, Card, dateTime, Notice, PageHeader, Skeleton } from '@/components/ui';
import { loadSettings, matchingVocabulary } from '@/lib/admin/content';
import { getTherapist } from '@/lib/admin/people';

export const metadata = { title: 'Therapist' };

export default function TherapistPage({ params }: PageProps<'/therapists/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem]" />}>
      <Therapist params={params} />
    </Suspense>
  );
}

async function Therapist({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, vocab, { platform }] = await Promise.all([getTherapist(id), matchingVocabulary(), loadSettings()]);
  if (!data) notFound();
  const { therapist: t, stats, setup, networks } = data;
  const docs = (t.verificationDocs as { type: string; name: string; uploadedAt: string }[] | undefined) ?? [];

  return (
    <>
      <PageHeader
        title={t.name}
        description={<span className="inline-flex flex-wrap items-center gap-2">{t.email} <VerificationBadge status={t.verificationStatus} /> <AccountBadges person={t} /></span>}
        back={{ href: '/therapists', label: 'Therapists' }}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <ApprovalCard t={t} docs={docs} />
          <Card className="p-5">
            <TherapistForm action={saveTherapist.bind(null, id)} therapist={t} vocab={vocab} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-4">
            <Stats items={[['Upcoming sessions', stats.upcoming], ['Completed', stats.completed], ['Rating', t.rating ? `${t.rating} ★ (${stats.reviews})` : '—'], ['Products', stats.products]]} />
            {networks.length > 0 && (
              <p className="mt-3 text-sm text-muted">
                In the network of {networks.map((o, i) => (
                  <span key={o.id}>{i > 0 && ', '}<Link href={`/organizations/${o.id}`} className="text-navy hover:underline">{o.name}</Link></span>
                ))}
              </p>
            )}
          </Card>
          <Card className="p-4">
            <h2 className="mb-1 font-semibold text-ink">Commission</h2>
            <p className="mb-3 text-sm text-muted">Leave empty to use the defaults in <Link href="/settings" className="text-navy hover:underline">Settings</Link>.</p>
            <CommissionForm action={saveCommission.bind(null, id)} therapist={t} defaults={{ session: platform.sessionCommissionRate ?? null, marketplace: platform.marketplaceCommissionRate }} />
          </Card>
          <AccountCard person={t} setup={setup} label="therapist" />
          <HistoryCard collection="users" recordId={id} />
        </div>
      </div>
    </>
  );
}

function ApprovalCard({ t, docs }: { t: Record<string, unknown> & { id: string }; docs: { type: string; name: string; uploadedAt: string }[] }) {
  const status = String(t.verificationStatus ?? 'not_submitted');
  const rejectAction = reject.bind(null, t.id);
  const approveAction = approve.bind(null, t.id);

  const intro: Record<string, string> = {
    pending: 'Waiting for your review. They are hidden from clients until you approve them.',
    approved: `Approved ${t.verifiedAt ? dateTime(t.verifiedAt) : ''}. Visible to clients and bookable.`,
    rejected: 'Rejected — hidden from clients. They can update their documents in the app and resubmit.',
    not_submitted: 'Signed up in the app but has not submitted verification documents yet. Hidden from clients.',
  };

  return (
    <Card className={status === 'pending' ? 'border-warn p-5' : 'p-5'}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-ink">Approval</h2>
        <VerificationBadge status={status} />
      </div>
      <p className="mt-1 text-sm text-muted">{intro[status] ?? ''}</p>
      {t.verificationNote ? <div className="mt-3"><Notice tone="bad">Reason given: {String(t.verificationNote)}</Notice></div> : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <dl className="space-y-1 text-sm">
          <div className="flex gap-2"><dt className="w-28 text-muted">Type</dt><dd className="capitalize text-ink">{String(t.proType)}</dd></div>
          <div className="flex gap-2"><dt className="w-28 text-muted">License</dt><dd className="text-ink">{String(t.license || '—')}</dd></div>
          <div className="flex gap-2"><dt className="w-28 text-muted">Submitted</dt><dd className="text-ink">{t.verificationSubmittedAt ? dateTime(t.verificationSubmittedAt) : '—'}</dd></div>
        </dl>
        <div>
          <p className="text-sm text-muted">Documents</p>
          {docs.length ? (
            <ul className="mt-1 space-y-1 text-sm">
              {docs.map((d) => (
                <li key={d.name + d.uploadedAt} className="flex items-center gap-2"><Badge>{d.type}</Badge><span className="truncate text-ink">{d.name}</span></li>
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-ink">None uploaded</p>}
          <p className="mt-2 text-xs text-faint">File viewing arrives with file storage (Phase 7).</p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-start gap-2 border-t border-line pt-4">
        {status !== 'approved' && (
          <ActionButton action={approveAction} variant="primary" confirm={status === 'pending' ? undefined : 'Approve without a submitted application?'}>
            Approve
          </ActionButton>
        )}
        {status === 'approved' ? (
          <ReasonAction action={rejectAction} label="Revoke approval" title="Why? (sent to the therapist)" placeholder="e.g. License expired — please upload the renewed license." submitLabel="Revoke approval" required />
        ) : status !== 'rejected' ? (
          <ReasonAction action={rejectAction} label="Reject" title="What should they fix? (sent to the therapist)" placeholder="e.g. The license photo is unreadable — please upload a clearer copy." submitLabel="Reject" required />
        ) : null}
      </div>
    </Card>
  );
}
