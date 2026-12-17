import { connection } from 'next/server';
import { corsHeaders, withCors } from '@/lib/api/router';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { checkPromo } from '@/lib/services/content';

const body = z.strictObject({
  code: z.string().trim().min(1).max(40),
  scope: z.enum(['sessions', 'marketplace']),
  subtotal: z.number().min(0).max(100_000),
});

// POST /api/v1/promo-codes/check  { code, scope, subtotal } -> { valid, discount } | { valid: false, reason }
// Only checks; the redemption is counted when the payment succeeds (Phase 5).
// TODO(Phase 7): rate-limit per IP so codes can't be guessed.
export async function POST(request: Request) {
  return withCors(request, await handle(request));
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

async function handle(request: Request) {
  await connection();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Send { code, scope, subtotal }' }, { status: 400 });
  const { code, scope, subtotal } = parsed.data;
  return Response.json(await checkPromo(await getDb(), code, scope, subtotal));
}
