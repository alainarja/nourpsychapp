// Records use `id` everywhere in code (as the app does); MongoDB stores it as `_id`.
type Row = Record<string, unknown>;

// Shape of a stored document: string ids (the app's ids), never ObjectId.
export type StoredDoc = { _id: string; [key: string]: unknown };

export function toMongo({ id, ...rest }: Row): StoredDoc {
  return { _id: id as string, ...rest };
}

export function fromMongo<T = Row>(doc: Row | null): T | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest } as T;
}
