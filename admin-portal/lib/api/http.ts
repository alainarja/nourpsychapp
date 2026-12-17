// Route-handler wrapper for the app's API: JSON in/out, bearer-token auth, role checks, and one error
// format: { error, fields? } with 400 (bad input), 401 (not signed in), 403 (not allowed), 404, 409.
import type { Db } from 'mongodb';
import { connection } from 'next/server';
import type { z } from 'zod';
import { getDb } from '../db/client';
import type { StoredDoc } from '../db/mapping';
import { ServiceError } from '../services/common';
import { userForAccessToken } from './tokens';

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) {
    super(message);
  }
}
export const notFound = (what = 'Not found.') => new ApiError(404, what);
export const forbidden = (what = 'You can’t do that.') => new ApiError(403, what);

export type Role = 'client' | 'pro' | 'org';
export type ApiUser = StoredDoc & { _id: string; role: Role; name: string; email: string };
export type Ctx<P> = { req: Request; db: Db; params: P; url: URL };
export type AuthedCtx<P> = Ctx<P> & { user: ApiUser; sessionId: string };

export async function parse<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const raw = await req.json().catch(() => undefined);
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? '_')] ??= issue.message;
    throw new ApiError(400, 'Please check the highlighted fields.', fields);
  }
  return parsed.data;
}

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) return Response.json({ error: err.message, ...(Object.keys(err.fields).length ? { fields: err.fields } : {}) }, { status: err.status });
  if (err instanceof ServiceError) return Response.json({ error: err.message, ...(Object.keys(err.fields).length ? { fields: err.fields } : {}) }, { status: 400 });
  console.error('[api]', err);
  return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
}

type RouteArgs = { params: Promise<Record<string, string | string[]>> };

// Public endpoint.
export function open<P = Record<string, string>>(fn: (ctx: Ctx<P>) => Promise<unknown>) {
  return async (req: Request, args?: RouteArgs) => {
    try {
      if (!process.env.VITEST) await connection(); // dynamic: never prerendered or cached
      const params = ((await args?.params) ?? {}) as P;
      const result = await fn({ req, db: await getDb(), params, url: new URL(req.url) });
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

// Signed-in endpoint, optionally for some roles only.
export function authed<P = Record<string, string>>(fn: (ctx: AuthedCtx<P>) => Promise<unknown>, roles?: Role[]) {
  return open<P>(async (ctx) => {
    const header = ctx.req.headers.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const found = token ? await userForAccessToken(ctx.db, token) : null;
    if (!found) throw new ApiError(401, 'Please sign in again.');
    const user = found.user as ApiUser;
    if (roles && !roles.includes(user.role)) throw forbidden();
    return fn({ ...ctx, user, sessionId: found.sessionId });
  });
}

export const actorOf = (u: ApiUser) => ({ id: u._id, name: String(u.name) });

// Strips secrets from a user document before it leaves the server.
export function publicUser(u: StoredDoc) {
  const out: Record<string, unknown> = { ...u, id: u._id };
  for (const k of ['_id', 'password', 'twoFactorSecret']) delete out[k];
  out.hasPassword = !!u.password;
  return out;
}
