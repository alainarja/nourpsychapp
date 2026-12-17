'use server';

import { refresh } from 'next/cache';
import { recordAudit } from '@/lib/audit';
import { requireAdmin } from '@/lib/auth/session';
import { getLiveDb, resetDemoData, setDemoMode } from '@/lib/db/client';

// Demo mode switches the portal and the app API to a separate demo database (see lib/db/client.ts).
// The switch and its history are kept in the live database.

export async function switchDemoMode(form: FormData) {
  const admin = await requireAdmin();
  const demo = form.get('demo') === 'on';
  await setDemoMode(demo, admin.name);
  await recordAudit(await getLiveDb(), {
    action: 'update',
    event: demo ? 'demo_mode.on' : 'demo_mode.off',
    actorId: admin.id,
    actorName: admin.name,
    collection: 'settings',
    recordId: 'demoMode',
    summary: demo ? 'Demo mode turned on' : 'Demo mode turned off',
  });
  refresh();
}

export async function reloadDemoData() {
  const admin = await requireAdmin();
  await resetDemoData();
  await recordAudit(await getLiveDb(), {
    action: 'update',
    event: 'demo_mode.reset',
    actorId: admin.id,
    actorName: admin.name,
    collection: 'settings',
    recordId: 'demoMode',
    summary: 'Demo data reloaded',
  });
  refresh();
}
