// Small router behind app/api/v1/[...path]/route.ts. Each route says who may call it; handlers
// receive the signed-in user and must scope every query to them.
import { authed, open, type AuthedCtx, type Ctx, type Role } from './http';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type Params = Record<string, string>;
type Route =
  | { method: Method; parts: string[]; public: true; fn: (ctx: Ctx<Params>) => Promise<unknown> }
  | { method: Method; parts: string[]; public: false; roles?: Role[]; fn: (ctx: AuthedCtx<Params>) => Promise<unknown> };

const routes: Route[] = [];
const split = (p: string) => p.split('/').filter(Boolean);

export const api = {
  public(method: Method, path: string, fn: (ctx: Ctx<Params>) => Promise<unknown>) {
    routes.push({ method, parts: split(path), public: true, fn });
  },
  user(method: Method, path: string, fn: (ctx: AuthedCtx<Params>) => Promise<unknown>, roles?: Role[]) {
    routes.push({ method, parts: split(path), public: false, roles, fn });
  },
};

function match(parts: string[], path: string[]) {
  if (parts.length !== path.length) return null;
  const params: Params = {};
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith(':')) params[parts[i].slice(1)] = decodeURIComponent(path[i]);
    else if (parts[i] !== path[i]) return null;
  }
  return params;
}

// Lists the routes (method + path + who), for docs and tests.
export const routeTable = () => routes.map((r) => ({ method: r.method, path: `/${r.parts.join('/')}`, access: r.public ? 'public' : (r.roles?.join('|') ?? 'any') }));

// Expo web calls the API from another origin (e.g. localhost:8081). Auth is a bearer token, never a
// cookie, so allowing an origin doesn't expose a session. Production: API_CORS_ORIGINS=a.com,b.com
export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  if (!origin) return {};
  const allowed = process.env.API_CORS_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed?.length ? allowed.includes(origin) : process.env.NODE_ENV !== 'production';
  return ok ? {
    'access-control-allow-origin': origin, vary: 'Origin',
    'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-max-age': '600',
  } : {};
}

export function withCors(req: Request, res: Response) {
  for (const [k, v] of Object.entries(corsHeaders(req))) res.headers.set(k, v);
  return res;
}

export async function dispatch(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  return withCors(req, await route(req));
}

async function route(req: Request) {
  const path = split(new URL(req.url).pathname.replace(/^\/api\/v1/, ''));
  let methodMismatch = false;
  for (const r of routes) {
    const params = match(r.parts, path);
    if (!params) continue;
    if (r.method !== req.method) { methodMismatch = true; continue; }
    const handler = r.public ? open(async (ctx) => r.fn({ ...ctx, params })) : authed(async (ctx) => r.fn({ ...ctx, params }), r.roles);
    return handler(req);
  }
  return Response.json({ error: methodMismatch ? 'Method not allowed.' : 'Not found.' }, { status: methodMismatch ? 405 : 404 });
}
