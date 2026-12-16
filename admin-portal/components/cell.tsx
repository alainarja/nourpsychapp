import type { Column } from '@/lib/admin/collections';
import { Badge, dateTime, money, shortDate, toneFor } from './ui';

// Renders one table cell according to its column format.
export function Cell({ column, value, refs }: { column: Column; value: unknown; refs: Record<string, string> }) {
  if (value === undefined || value === null || value === '') return <span className="text-faint">—</span>;
  switch (column.format) {
    case 'bool':
      return value ? <Badge tone="ok">Yes</Badge> : <span className="text-muted">No</span>;
    case 'badge':
      return <Badge tone={toneFor(String(value))}>{String(value)}</Badge>;
    case 'money':
      return <span className="tabular-nums">{money(value)}</span>;
    case 'date':
      return <span className="whitespace-nowrap">{shortDate(value)}</span>;
    case 'datetime':
      return <span className="whitespace-nowrap">{dateTime(value)}</span>;
    case 'ref':
      return <span title={String(value)}>{refs[String(value)] ?? String(value)}</span>;
    default: {
      const s = typeof value === 'string' ? value : JSON.stringify(value);
      return <span title={s.length > 60 ? s : undefined}>{s.length > 60 ? `${s.slice(0, 57)}…` : s}</span>;
    }
  }
}
