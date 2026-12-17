import { createHash } from 'node:crypto';
import { connection } from 'next/server';
import { corsHeaders, withCors } from '@/lib/api/router';
import { getDb } from '@/lib/db/client';
import { appContent } from '@/lib/services/content';

// GET /api/v1/content?country=LB&role=client
// Everything the app used to hard-code: consents (published versions), assessments, note templates,
// Mirror rules, crisis lines for the country, matching vocabulary and checkout settings.
// Public (no personal data), so the app can load it before sign-in. Supports If-None-Match.
export async function GET(request: Request) {
  return withCors(request, await handle(request));
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

async function handle(request: Request) {
  await connection();
  const url = new URL(request.url);
  const country = url.searchParams.get('country')?.slice(0, 2) || undefined;
  const role = url.searchParams.get('role') || undefined;
  if (role && !['client', 'pro', 'org', 'admin'].includes(role)) return Response.json({ error: 'Unknown role' }, { status: 400 });
  try {
    const body = JSON.stringify(await appContent(await getDb(), { country, role }));
    const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    const headers = { 'Content-Type': 'application/json', ETag: etag, 'Cache-Control': 'no-cache' };
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers });
  } catch (err) {
    console.error('[content]', err);
    return Response.json({ error: 'Content unavailable' }, { status: 503 });
  }
}
