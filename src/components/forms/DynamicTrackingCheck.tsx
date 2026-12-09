'use client';
import { useEffect, useState } from 'react';
import { findTrackingMatches, isBlockingMatch, type TrackingMatch } from './workflows/tracking';

export default function DynamicTrackingCheck({ tracking, carrier, excludeId }: {
  tracking: string; carrier: unknown; excludeId?: string | null;
}) {
  const [result, setResult] = useState<{ key: string; matches: TrackingMatch[]; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([tracking.trim(), excludeId ?? null, retry]);
  useEffect(() => {
    if (!tracking.trim()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const matches = await findTrackingMatches(tracking, excludeId);
        if (!cancelled) setResult({ key, matches });
      } catch {
        if (!cancelled) setResult({ key, matches: [], error: 'Unable to check tracking number.' });
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tracking, excludeId, key]);
  if (!tracking.trim()) return null;
  if (result?.key !== key) return <p role="status" className="text-sm text-slate-500">Checking tracking number…</p>;
  if (result.error) return <div role="status" className="text-sm text-amber-800">{result.error} <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button></div>;
  if (!result.matches.length) return <p role="status" className="text-sm text-green-700">No matching active records found.</p>;
  const blocking = result.matches.some(match => isBlockingMatch(match, carrier));
  return <div role="status" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
    <strong>{blocking ? 'Duplicate pending package — cannot submit' : 'Existing tracking number — review before saving'}</strong>
    {result.matches.map(match => <div key={match.id} className="rounded border bg-white p-2">
      <p>{match.internal_tracking_number || 'No internal number'} · {match.carrier || 'Unknown carrier'}</p>
      <p>{match.status}</p>
    </div>)}
  </div>;
}
