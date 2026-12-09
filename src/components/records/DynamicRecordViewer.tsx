'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface RecordLinks {
  packageId: string;
  deliveryId?: string | null;
  externalPickupId?: string | null;
}
interface SavedField {
  id: string;
  form_key: string;
  configuration_version: number;
  section_name: string;
  field_label: string;
  field_type: string;
  field_value: unknown;
}
const mediaTypes = new Set(['signature', 'photo', 'file']);
function formatValue(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(formatValue).join(', ') || '—';
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return typeof obj.name === 'string' ? obj.name + (obj.position ? ` (${obj.position})` : '') : JSON.stringify(value);
  }
  return String(value);
}
function SavedAttachment({ path, type, label }: {path: string; type: string; label: string}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setUrl(''); setError(''); setLoading(true);
    async function load() {
      try {
        const {data, error} = await supabase.storage.from('custom-form-media').createSignedUrl(path, 300);
        if (error || !data?.signedUrl) throw new Error(error?.message || 'Attachment unavailable');
        if (!cancelled) setUrl(data.signedUrl);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Attachment unavailable');
      } finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [path, retry]);
  return <div className="space-y-1">
    {loading && <p className="text-xs text-gray-500">Loading {type === 'signature' ? 'signature' : 'attachment'}…</p>}
    {error && <div role="alert" className="text-red-700 text-xs">{error} <button type="button" onClick={() => setRetry(v => v + 1)} className="underline">Retry</button></div>}
    {url && !error && (type === 'file' ? <a href={url} target="_blank" rel="noreferrer" className="block underline">Open file</a> : <img src={url} alt={label} onError={() => setError('Image unavailable.')} className={type === 'signature' ? 'w-full max-w-sm h-32 object-contain bg-white border rounded-lg' : 'max-h-48 max-w-full object-contain border rounded-lg'} />)}
    {url && type === 'file' && <button type="button" onClick={() => setRetry(v => v + 1)} className="text-xs underline">Refresh file link</button>}
  </div>;
}
export default function DynamicRecordViewer({ packageId, deliveryId, externalPickupId, mediaOnly = false }: RecordLinks & {mediaOnly?: boolean}) {
  const [fields, setFields] = useState<SavedField[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(''); setFields([]);
    async function load() {
      try {
        const links = [{column: 'package_id', id: packageId}, ...(deliveryId ? [{column: 'delivery_id', id: deliveryId}] : []), ...(externalPickupId ? [{column: 'external_pickup_id', id: externalPickupId}] : [])];
        const rows: SavedField[] = [];
        for (const link of links) {
          for (let offset = 0; ; offset += 200) {
            const {data, error} = await supabase.from('custom_field_values').select('id,form_key,configuration_version,section_name,field_label,field_type,field_value').eq(link.column, link.id).order('created_at').order('id').range(offset, offset + 199);
            if (error) throw new Error(error.message);
            rows.push(...((data ?? []) as SavedField[]));
            if (!data || data.length < 200) break;
          }
        }
        if (!cancelled) setFields(rows);
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load saved fields'); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load(); return () => { cancelled = true; };
  }, [packageId, deliveryId, externalPickupId, retry]);
  const visible = fields.filter(f => !mediaOnly || mediaTypes.has(f.field_type));
  return <section className="border-t pt-3 space-y-3">
    <h3 className="font-bold text-gray-900">{mediaOnly ? 'Additional submitted media' : 'Additional submitted fields'}</h3>
    {loading ? <p>Loading saved fields…</p> : error ? <div role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => setRetry(v => v + 1)}>Retry</button></div> : !visible.length ? <p className="text-sm text-gray-500">No additional fields visible to this account.</p> : visible.map(f => <div key={f.id} className="rounded-lg border p-3 space-y-1">
      <p className="text-xs text-gray-500">{f.form_key.replaceAll('_', ' ')} · {f.section_name} · v{f.configuration_version}</p>
      <p className="font-semibold text-sm">{f.field_label}</p>
      {mediaTypes.has(f.field_type) ? ((typeof f.field_value === 'string' || (Array.isArray(f.field_value) && f.field_value.length)) ? (Array.isArray(f.field_value) ? f.field_value : [f.field_value]).filter((v): v is string => typeof v === 'string' && v.length > 0).map((path,i) => <SavedAttachment key={`${path}-${i}`} path={path} type={f.field_type} label={f.field_label}/>) : <p className="text-sm">No attachment recorded.</p>) : <p className="text-sm whitespace-pre-wrap break-words">{formatValue(f.field_value)}</p>}
    </div>)}
  </section>;
}
