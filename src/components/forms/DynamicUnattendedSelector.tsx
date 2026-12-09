'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface UnattendedReport {
  id: string;
  internal_tracking_number: string | null;
  security_guard_name: string | null;
  received_by: string | null;
  found_building: string | null;
  found_location: string | null;
  stored_location: string | null;
  notes: string | null;
  photo_url: string | null;
  photo_urls: string[] | null;
}
interface Props {
  selected: UnattendedReport | null;
  onSelect: (report: UnattendedReport | null) => void;
  disabled?: boolean;
}
export default function DynamicUnattendedSelector({selected, onSelect, disabled = false}: Props) {
  const [reports, setReports] = useState<UnattendedReport[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError('');
      try {
        const {data, error} = await supabase.from('packages')
          .select('id,internal_tracking_number,security_guard_name,received_by,found_building,found_location,stored_location,notes,photo_url,photo_urls')
          .eq('status', 'Unattended').eq('is_unattended', true)
          .is('intake_completed_at', null).is('deleted_at', null)
          .order('received_at', {ascending: false});
        if (error) throw error;
        if (!cancelled) setReports((data ?? []) as UnattendedReport[]);
      } catch (err) {
        if (!cancelled) { setReports([]); setError(err && typeof err === 'object' && 'message' in err ? String(err.message) : 'Unable to load reports.'); }
      } finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [revision]);
  const filtered = reports.filter(report => [report.internal_tracking_number, report.found_building, report.found_location, report.stored_location, report.security_guard_name, report.received_by].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const unavailable = selected && !loading && !error && !reports.some(r => r.id === selected.id);
  function choose(report: UnattendedReport | null) {
    if (disabled || (report && (loading || error))) return;
    if (report?.id === selected?.id) return;
    if (window.confirm('Change intake report? Current unsaved form entries will be cleared.')) onSelect(report);
  }
  return <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Unattended Packages Awaiting Intake ({reports.length})</h3>
      <button type="button" disabled={disabled || loading} onClick={() => setRevision(n => n + 1)} className="text-blue-700 underline disabled:opacity-50">Refresh</button>
    </div>
    <input aria-label="Search unattended packages" value={search} onChange={e => setSearch(e.target.value)} disabled={disabled} placeholder="Search internal tracking number, location or guard" className="w-full rounded-lg border bg-white p-2" />
    {loading && <p role="status" className="text-sm">Loading reports…</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!loading && !error && <div className="max-h-56 overflow-y-auto space-y-2">
      {filtered.map(report => <button key={report.id} type="button" aria-pressed={selected?.id === report.id} disabled={disabled} onClick={() => choose(report)} className={`block w-full text-left rounded-lg border p-3 ${selected?.id === report.id ? 'border-blue-600 bg-blue-50' : 'bg-white'}`}>
        <strong>{report.internal_tracking_number || 'Security report'}</strong>
        <p>{report.found_building} — {report.found_location}</p>
        <p className="text-sm">Reported by {report.security_guard_name || report.received_by || 'Security'}</p>
      </button>)}
      {!filtered.length && <p className="text-sm">{reports.length ? 'No matching reports.' : 'No reports awaiting intake.'}</p>}
    </div>}
    {selected && <div className="rounded-lg border bg-white p-3 space-y-2">
      <strong>Processing {selected.internal_tracking_number || 'existing report'}</strong>
      <p className="text-sm">Found at: {selected.found_building || 'Unknown'} — {selected.found_location || 'Unknown'}</p>
      <p className="text-sm">Stored at: {selected.stored_location || 'Not specified'}</p>
      <p className="text-sm whitespace-pre-wrap">{selected.notes}</p>
      <div className="flex flex-wrap gap-3">{[...new Set([selected.photo_url, ...(selected.photo_urls ?? [])])].filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url)).map((url,i) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">Evidence photo {i+1}</a>)}</div>
      {unavailable && <p role="alert" className="text-red-700 text-sm">This report is no longer available. Cancel the selection.</p>}
      <button type="button" disabled={disabled} onClick={() => choose(null)} className="text-blue-700 underline">Cancel and return to regular intake</button>
    </div>}
  </section>;
}
