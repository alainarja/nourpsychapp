import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Cell } from '@/components/cell';
import { Button, Card, EmptyState, LinkButton, Notice, PageHeader, Skeleton, cx } from '@/components/ui';
import { COLLECTION_CONFIG } from '@/lib/admin/collections';
import { listRecords } from '@/lib/admin/data';
import { isCollection } from '@/lib/schemas';

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export async function generateMetadata({ params }: PageProps<'/data/[collection]'>) {
  const { collection } = await params;
  return { title: isCollection(collection) ? COLLECTION_CONFIG[collection].label : 'Data' };
}

export default function CollectionPage({ params, searchParams }: PageProps<'/data/[collection]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem]" />}>
      <CollectionList params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CollectionList({ params, searchParams }: { params: Promise<{ collection: string }>; searchParams: Promise<Search> }) {
  const { collection } = await params;
  if (!isCollection(collection)) notFound();
  const config = COLLECTION_CONFIG[collection];
  const back = { href: '/data', label: 'Data' };

  if (config.managedAt) redirect(config.managedAt.href);
  if (config.restricted) {
    return (
      <>
        <PageHeader title={config.label} back={back} />
        <Notice tone="warn">This collection holds clinical or personal data and is not browsable in the portal.</Notice>
      </>
    );
  }

  const sp = await searchParams;
  const q = one(sp.q);
  const sort = one(sp.sort) || '-createdAt';
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const filters = Object.fromEntries((config.filters ?? []).map((f) => [f.key, one(sp[f.key])]));
  const data = await listRecords(collection, { q, page, sort, filters });

  // Builds a link to this list with some parameters changed (empty value = removed).
  const href = (changes: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const current: Record<string, string> = { q, sort, page: String(page), ...filters };
    for (const [k, v] of Object.entries({ ...current, ...changes })) if (v !== undefined && v !== '' && !(k === 'page' && v === '1') && !(k === 'sort' && v === '-createdAt')) params.set(k, String(v));
    const s = params.toString();
    return `/data/${collection}${s ? `?${s}` : ''}`;
  };
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const filtered = !!q || Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={config.label}
        description={config.description}
        back={back}
        actions={config.canCreate !== false && <LinkButton href={`/data/${collection}/new`}>New {config.singular.toLowerCase()}</LinkButton>}
      />
      {one(sp.deleted) && <div className="mb-4"><Notice tone="ok">{config.singular} deleted.</Notice></div>}
      {config.note && <div className="mb-4"><Notice>{config.note}</Notice></div>}

      <form className="mb-4 flex flex-wrap items-end gap-2" action={`/data/${collection}`}>
        <label className="flex min-w-48 flex-1 flex-col text-xs font-medium text-muted">
          Search
          <input
            name="q"
            defaultValue={q}
            placeholder={config.search.length ? `Search ${config.search.join(', ')} or id` : 'Search by id'}
            className="mt-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-navy"
          />
        </label>
        {config.filters?.map((f) => (
          <label key={f.key} className="flex flex-col text-xs font-medium text-muted">
            {f.label}
            <select name={f.key} defaultValue={filters[f.key]} className="mt-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink">
              <option value="">All</option>
              {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
        ))}
        {sort !== '-createdAt' && <input type="hidden" name="sort" value={sort} />}
        <Button type="submit" variant="secondary">Apply</Button>
        {filtered && <LinkButton href={`/data/${collection}`} variant="ghost">Clear</LinkButton>}
      </form>

      <Card className="overflow-hidden">
        {data.items.length === 0 ? (
          <EmptyState title={filtered ? 'No matching records' : 'Nothing here yet'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-page text-xs uppercase tracking-wide text-muted">
                <tr>
                  {config.columns.map((c) => {
                    const active = sort.replace(/^-/, '') === c.key;
                    const next = active && !sort.startsWith('-') ? `-${c.key}` : c.key;
                    return (
                      <th key={c.key} className="px-4 py-2.5 font-medium" aria-sort={active ? (sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>
                        <Link href={href({ sort: next, page: 1 })} className={cx('hover:text-navy', active && 'text-navy')}>
                          {c.label}{active ? (sort.startsWith('-') ? ' ↓' : ' ↑') : ''}
                        </Link>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((row) => (
                  <tr key={row.id} className="hover:bg-page">
                    {config.columns.map((c, i) => (
                      <td key={c.key} className="max-w-xs px-4 py-2.5 text-ink">
                        {i === 0 ? (
                          <Link href={`/data/${collection}/${row.id}`} className="font-medium text-navy hover:underline">
                            <Cell column={c} value={row[c.key]} refs={data.refs} />
                          </Link>
                        ) : (
                          <Cell column={c} value={row[c.key]} refs={data.refs} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>
          {data.total} record{data.total === 1 ? '' : 's'}
          {pages > 1 && ` · page ${page} of ${pages}`}
        </span>
        {pages > 1 && (
          <div className="flex gap-2">
            {page > 1 ? <LinkButton variant="secondary" href={href({ page: page - 1 })}>Previous</LinkButton> : <Button variant="secondary" disabled>Previous</Button>}
            {page < pages ? <LinkButton variant="secondary" href={href({ page: page + 1 })}>Next</LinkButton> : <Button variant="secondary" disabled>Next</Button>}
          </div>
        )}
      </div>
    </>
  );
}
