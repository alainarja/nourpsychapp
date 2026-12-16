// Platform commission: one default per kind in Settings, optionally overridden per therapist.
import type { Db } from 'mongodb';
import { auditedUpdate, getUser, ServiceError, type Actor } from './common';
import { getSettings } from './content';

export type CommissionKind = 'session' | 'marketplace';
const FIELD = { session: 'sessionCommissionRate', marketplace: 'marketplaceCommissionRate' } as const;

type Rates = { sessionCommissionRate?: number | null; marketplaceCommissionRate?: number | null };

// The rate that applies and where it comes from. rate null = not decided yet ("to be confirmed").
export function effectiveRate(defaults: Rates, pro: Rates | null | undefined, kind: CommissionKind) {
  const own = pro?.[FIELD[kind]];
  if (own !== undefined && own !== null) return { rate: own, source: 'therapist' as const };
  return { rate: defaults[FIELD[kind]] ?? null, source: 'default' as const };
}

export async function commissionFor(db: Db, proId: string, kind: CommissionKind) {
  const [settings, pro] = await Promise.all([getSettings(db, 'platform'), getUser(db, proId)]);
  return effectiveRate(settings, pro as Rates | null, kind);
}

// Split a gross amount; a missing rate takes nothing (shown as "to be confirmed").
export function splitAmount(gross: number, rate: number | null) {
  const commission = Math.round(gross * (rate ?? 0) * 100) / 100;
  return { gross, commission, net: Math.round((gross - commission) * 100) / 100 };
}

// null = use the default from Settings.
export async function setTherapistCommission(db: Db, actor: Actor, proId: string, rates: Rates) {
  const pro = await getUser(db, proId);
  if (!pro || pro.role !== 'pro') throw new ServiceError('Therapist not found.');
  for (const [k, v] of Object.entries(rates)) {
    if (v !== null && v !== undefined && (v < 0 || v > 1)) throw new ServiceError('Check the rates.', { [k]: 'Between 0 and 100%' });
  }
  return auditedUpdate(db, actor, 'users', proId, rates, 'therapist.commission_changed');
}
