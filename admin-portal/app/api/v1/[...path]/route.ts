// The app's JSON API. Routes are declared in lib/api/endpoints/*; see lib/api/router.ts.
// /api/v1/content and /api/v1/promo-codes/check have their own route files.
import { dispatch } from '@/lib/api';

export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
export const PUT = dispatch;
export const DELETE = dispatch;
export const OPTIONS = dispatch;
