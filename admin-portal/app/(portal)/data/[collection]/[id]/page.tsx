import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { removeRecord, saveRecord } from '@/app/actions/records';
import { AuditList } from '@/components/audit-list';
import { DeleteButton, RecordForm } from '@/components/record-form';
import { Card, dateTime, Notice, PageHeader, Skeleton } from '@/components/ui';
import { COLLECTION_CONFIG } from '@/lib/admin/collections';
import { auditEntries, getRecord } from '@/lib/admin/data';
import { describeFields } from '@/lib/admin/fields';
import { isCollection } from '@/lib/schemas';

export async function generateMetadata({ params }: PageProps<'/data/[collection]/[id]'>) {
  const { collection } = await params;
  return { title: isCollection(collection) ? COLLECTION_CONFIG[collection].singular : 'Record' };
}

export default function RecordPage({ params, searchParams }: PageProps<'/data/[collection]/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[36rem]" />}>
      <Record params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Record({ params, searchParams }: { params: Promise<{ collection: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { collection, id } = await params;
  if (!isCollection(collection) || COLLECTION_CONFIG[collection].restricted || COLLECTION_CONFIG[collection].managedAt) notFound();
  const config = COLLECTION_CONFIG[collection];
  const [record, history, sp] = await Promise.all([getRecord(collection, id), auditEntries({ collection, recordId: id, pageSize: 20 }), searchParams]);
  if (!record) notFound();

  const fields = describeFields(collection, collection === 'users' ? String(record.role) : undefined);
  const title = String(record[config.titleField] ?? record.id);

  return (
    <>
      <PageHeader
        title={title.length > 70 ? `${title.slice(0, 67)}…` : title}
        description={`${config.singular} · ${record.id}`}
        back={{ href: `/data/${collection}`, label: config.label }}
        actions={config.canDelete !== false && <DeleteButton action={removeRecord.bind(null, collection, id)} label={config.singular.toLowerCase()} />}
      />
      {sp.created && <div className="mb-4"><Notice tone="ok">{config.singular} created.</Notice></div>}
      {config.note && <div className="mb-4"><Notice>{config.note}</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="p-5">
          <RecordForm fields={fields} record={record} action={saveRecord.bind(null, collection, id)} submitLabel="Save changes" />
        </Card>
        <div className="space-y-6">
          <Card className="p-4 text-sm">
            <dl className="space-y-2">
              <div><dt className="text-muted">Id</dt><dd className="break-all font-mono text-xs text-ink">{record.id}</dd></div>
              <div><dt className="text-muted">Created</dt><dd className="text-ink">{dateTime(record.createdAt)}</dd></div>
              <div><dt className="text-muted">Last updated</dt><dd className="text-ink">{record.updatedAt ? dateTime(record.updatedAt) : 'Never'}</dd></div>
            </dl>
          </Card>
          <Card>
            <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">History</h2>
            <AuditList entries={history.items} />
          </Card>
        </div>
      </div>
    </>
  );
}
