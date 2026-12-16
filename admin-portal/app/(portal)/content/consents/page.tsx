import { Suspense } from 'react';
import { NameCell, Table } from '@/components/people-ui';
import { Badge, Card, LinkButton, PageHeader, Skeleton, shortDate } from '@/components/ui';
import { listConsents } from '@/lib/admin/content';

export const metadata = { title: 'Consents' };

const ROLE_LABEL: Record<string, string> = { client: 'Clients', pro: 'Therapists', org: 'Organizations', admin: 'Admins' };

export default function ConsentsPage() {
  return (
    <>
      <PageHeader
        title="Consents"
        description="Each document has versions. Users accept a specific version, so a published version is never edited: you write a new draft and publish it."
        back={{ href: '/content', label: 'Content' }}
        actions={<LinkButton href="/content/consents/new">New document</LinkButton>}
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const rows = await listConsents();
  return (
    <Card>
      <Table head={['Document', 'Shown to', 'Required', 'Current version', '']}>
        {rows.map(({ key, published, draft }) => {
          const doc = published ?? draft!;
          return (
            <tr key={key} className="hover:bg-page">
              <NameCell href={`/content/consents/${key}`} name={doc.title} email={key} />
              <td className="px-4 py-3 text-ink">{doc.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')}</td>
              <td className="px-4 py-3 text-ink">{doc.required ? 'Yes' : <span className="text-muted">Optional</span>}</td>
              <td className="px-4 py-3 whitespace-nowrap text-ink">{published ? `v${published.version} · ${shortDate(published.publishedAt)}` : <span className="text-muted">Not published</span>}</td>
              <td className="px-4 py-3">{draft && <Badge tone="warn">Draft v{draft.version}</Badge>}</td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
