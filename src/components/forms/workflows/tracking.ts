import { supabase } from '@/lib/supabase';

export interface TrackingMatch {
  id: string;
  tracking_number: string | null;
  internal_tracking_number: string | null;
  carrier: string | null;
  status: string;
}

export const normalizeTracking = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

export async function findTrackingMatches(tracking: string, excludeId?: string | null): Promise<TrackingMatch[]> {
  // Escape LIKE wildcards; no substring matching.
  const pattern = tracking.trim().replace(/[\\%_]/g, '\\$&');
  if (!pattern) return [];
  let query = supabase.from('packages')
    .select('id,tracking_number,internal_tracking_number,carrier,status')
    .is('deleted_at', null).ilike('tracking_number', pattern);
  if (excludeId) query = query.neq('id', excludeId);
  const { data, error } = await query.limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as TrackingMatch[];
}

export function isBlockingMatch(match: TrackingMatch, carrier: unknown) {
  return match.status === 'Pending' && !!normalizeTracking(carrier) &&
    normalizeTracking(match.carrier) === normalizeTracking(carrier);
}
