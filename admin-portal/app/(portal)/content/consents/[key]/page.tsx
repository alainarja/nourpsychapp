import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { discardDraft, publishConsentDraft, saveConsentDraft, startConsentVersion } from '@/app/actions/content';
import { ConsentDraftForm, PublishConsentForm } from '@/components/content-forms';
import { ActionButton } from '@/components/people-forms';
import { HistoryCard } from '@/components/people-ui';
import { Badge, Card, dateTime, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { getConsent } from '@/lib/admin/content';

export const metadata = { title: 'Consent document' };

export default function ConsentPage({ params }: PageProps<'/content/consents/[key]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[36rem]" />}>
      <Consent params={params} />
    </Suspense>
  );
}

async function Consent({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const data = await getConsent(key);
  if (!data) notFound();
  const { versions, published, draft } = data;
  const title = (published ?? draft ?? versions[0]).title;

  return (
    <>
      <PageHeader title={title} description={`Key: ${key}`} back={{ href: '/content/consents', label: 'Consents' }} />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          {draft ? (
            <>
              <Card className="border-warn p-5">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-ink">Draft · version {draft.version}</h2>
                  <Badge tone="warn">Not visible to users</Badge>
                </div>
                <p className="mb-4 text-sm text-muted">{published ? `Users currently see version ${published.version}.` : 'Nobody sees this document yet.'}</p>
                <div className="flex flex-wrap items-start gap-3">
                  <PublishConsentForm action={publishConsentDraft.bind(null, draft.id)} version={draft.version} isUpdate={!!published} />
                  <ActionButton action={discardDraft.bind(null, draft.id)} variant="ghost" className="text-bad" confirm="Discard this draft?">Discard draft</ActionButton>
                </div>
              </Card>
              <Card className="p-5">
                <ConsentDraftForm action={saveConsentDraft.bind(null, draft.id)} draft={draft} />
              </Card>
            </>
          ) : (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-ink">Current version</h2>
                  <p className="text-sm text-muted">Published versions can’t be edited. Start a new version to make changes.</p>
                </div>
                <ActionButton action={startConsentVersion.bind(null, key)} variant="primary">Start version {(versions[0]?.version ?? 0) + 1}</ActionButton>
              </div>
            </Card>
          )}
          {published && <ConsentView doc={published} />}
        </div>
        <div className="space-y-6">
          <Card>
            <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">Versions</h2>
            <ul className="divide-y divide-line">
              {versions.map((v) => (
                <li key={v.id} className="px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">Version {v.version}</span>
                    <Badge tone={v.status === 'published' ? 'ok' : v.status === 'draft' ? 'warn' : toneFor(v.status)}>{v.status}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {v.publishedAt ? `Published ${dateTime(v.publishedAt)}` : `Created ${dateTime(v.createdAt)}`}
                    {v.requiresReacceptance && ' · re-acceptance required'}
                  </div>
                  {v.changeNote && <p className="mt-1 text-ink">{v.changeNote}</p>}
                </li>
              ))}
            </ul>
          </Card>
          <HistoryCard collection="consentDocuments" recordId={(draft ?? published ?? versions[0]).id} />
        </div>
      </div>
    </>
  );
}

function ConsentView({ doc }: { doc: { version: number; title: string; summary: string; body?: string; titleAr?: string; summaryAr?: string; bodyAr?: string; roles: string[]; required: boolean } }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-ink">Published · version {doc.version}</h2>
        <Badge tone="ok">What users see</Badge>
        <Badge>{doc.required ? 'Required' : 'Optional'}</Badge>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <p className="font-medium text-ink">{doc.title}</p>
          <p className="mt-1 text-sm text-ink">{doc.summary}</p>
          {doc.body && <p className="mt-3 whitespace-pre-wrap text-sm text-muted">{doc.body}</p>}
        </div>
        <div dir="rtl">
          <p className="font-medium text-ink">{doc.titleAr ?? <span className="text-muted">لا يوجد عنوان عربي</span>}</p>
          {doc.summaryAr && <p className="mt-1 text-sm text-ink">{doc.summaryAr}</p>}
          {doc.bodyAr && <p className="mt-3 whitespace-pre-wrap text-sm text-muted">{doc.bodyAr}</p>}
        </div>
      </div>
    </Card>
  );
}
