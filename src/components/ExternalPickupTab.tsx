'use client';

import { useEffect, useRef, useState } from 'react';
import SignaturePad from 'signature_pad';
import { supabase } from '@/lib/supabase';
import { useFormConfiguration } from '@/hooks/useFormConfiguration';
import { useDynamicForm } from '@/hooks/useDynamicForm';
import type { FormConfiguration } from '@/types/formConfig';
import DynamicSection from './forms/DynamicSection';
import DynamicField, { type DynamicFieldProps } from './forms/DynamicField';
import DynamicRosterField from './forms/DynamicRosterField';
import DynamicMediaField from './forms/DynamicMediaField';

interface PickupPackage {
  id: string;
  recipient_name: string;
  recipient_email: string | null;
  tracking_number: string | null;
  internal_tracking_number: string | null;
  carrier: string | null;
  building: string | null;
  room_number: string | null;
}

const KEYS = ['addressee_name', 'department', 'building', 'room_number', 'email'] as const;
type Key = typeof KEYS[number];
const EMPTY: Record<Key, string> = { addressee_name: '', department: '', building: '', room_number: '', email: '' };
const LABELS: Record<Key, string> = { addressee_name: 'Addressee Name', department: 'Department', building: 'Building', room_number: 'Room Number', email: 'Email' };

export default function ExternalPickupTab({ onSaved }: { onSaved?: () => void | Promise<void> }) {
  const { configuration, loading, error } = useFormConfiguration('external_pickup');
  if (loading) return <p>Loading pickup configuration...</p>;
  if (!configuration?.enabled) return <p>{error || 'Sign in and ask a manager to publish the pickup configuration.'}</p>;
  return <ConfiguredPickup key={`${configuration.form_key}:${configuration.version}`} configuration={configuration} onSaved={onSaved} />;
}

function ConfiguredPickup({ configuration, onSaved }: { configuration: FormConfiguration; onSaved?: () => void | Promise<void> }) {
  const dynamic = useDynamicForm(configuration);
  const busyFields = useRef(new Set<string>());
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaReset, setMediaReset] = useState(0);
  function renderCustomField(props: DynamicFieldProps) {
    if (['staff_selector', 'security_guard_selector'].includes(props.field.field_type)) return <DynamicRosterField {...props} />;
    if (['photo', 'signature', 'file'].includes(props.field.field_type)) return <DynamicMediaField {...props} getSubmissionId={dynamic.getSubmissionId} onBusyChange={busy => {
      if (busy) busyFields.current.add(props.field.field_key); else busyFields.current.delete(props.field.field_key);
      setMediaBusy(busyFields.current.size > 0);
    }} />;
    return <DynamicField {...props} />;
  }
  const [values, setValues] = useState({ ...EMPTY });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const busy = useRef(false);
  const [packages, setPackages] = useState<PickupPackage[]>([]);
  const [selectedPackageIds, setSelectedPackageIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [packagesLoading, setPackagesLoading] = useState(true);
  const [packagesError, setPackagesError] = useState('');
  const fields = configuration?.sections.filter(s => s.visible).flatMap(s => s.fields.filter(f => f.visible)) ?? [];
  const signature = fields.find(f => f.field_key === 'signature');
  const signatureVisible = Boolean(signature);

  async function loadPackages() {
  setPackagesLoading(true);
  setPackagesError('');

  try {
    const { data, error } = await supabase
      .from('packages')
      .select(`
        id,
        recipient_name,
        recipient_email,
        tracking_number,
        internal_tracking_number,
        carrier,
        building,
        room_number
      `)
      .eq('status', 'Pending')
      .is('delivery_id', null)
      .is('external_pickup_id', null)
      .order('received_at', { ascending: false });

    if (error) throw error;

    setPackages(data || []);
  } catch (err) {
    setPackages([]);
    setPackagesError(
      (err as { message?: string }).message ||
      'Unable to load packages.'
    );
  } finally {
    setPackagesLoading(false);
  }
}

useEffect(() => {
  void loadPackages();
}, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !signatureVisible) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    canvas.getContext('2d')?.scale(ratio, ratio);
    const pad = new SignaturePad(canvas, { backgroundColor: 'rgb(255,255,255)' });
    padRef.current = pad;
    return () => { pad.off(); padRef.current = null; };
  }, [signatureVisible]);

  const filteredPackages = packages.filter(pkg => {
  const q = search.trim().toLowerCase();

  return [
    pkg.recipient_name,
    pkg.tracking_number,
    pkg.internal_tracking_number,
    pkg.carrier,
    pkg.building
  ].some(value => value?.toLowerCase().includes(q));
});

function togglePackage(pkg: PickupPackage) {
  if (busy.current || busyFields.current.size) return;
  if (selectedPackageIds.includes(pkg.id)) {
    const remaining = selectedPackageIds.filter(
      id => id !== pkg.id
    );

    setSelectedPackageIds(remaining);
    padRef.current?.clear();

    if (remaining.length === 0) {
      setValues({ ...EMPTY });
      dynamic.reset(); setMediaReset(n => n + 1);
      padRef.current?.clear();
    }

    return;
  }

  const first = packages.find(
    p => p.id === selectedPackageIds[0]
  );

  if (first && (
    first.recipient_name.trim().toLowerCase() !==
    pkg.recipient_name.trim().toLowerCase() ||
    (first.recipient_email && pkg.recipient_email &&
      first.recipient_email.toLowerCase() !==
      pkg.recipient_email.toLowerCase())
  )) {
    setFailed(true);
    setMessage('Please select packages for the same addressee.');
    return;
  }

  setSelectedPackageIds(ids => [...ids, pkg.id]);
  setMessage('');
  padRef.current?.clear();

  if (!first) {
    setValues({
      ...EMPTY,
      addressee_name: pkg.recipient_name || '',
      email: pkg.recipient_email || '',
      building: fields.find(f => f.field_key === 'building')?.options.some(o => o.active && o.value === pkg.building) ? pkg.building || '' : '',
      room_number: pkg.room_number || '',
    });
  }
}

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current || busyFields.current.size) return;
    if (!navigator.onLine) { setFailed(true); setMessage('Reconnect before saving pickup.'); return; }
    setMessage(''); setFailed(false);
    const payload = { ...EMPTY };
    for (const key of KEYS) {
      const f = fields.find(item => item.field_key === key);
      if (!f) continue;
      payload[key] = values[key].trim();
      if (f.required && !payload[key]) { setFailed(true); setMessage(`${f.field_label} is required.`); return; }
      if (f.field_type === 'dropdown' && payload[key] && !f.options.some(o => o.active && o.value === payload[key])) { setFailed(true); setMessage(`Select a valid ${f.field_label}.`); return; }
    }
    const pad = padRef.current;
    const hasSignature = signatureVisible && !!pad && !pad.isEmpty();
    if (signature?.required && !hasSignature) { setFailed(true); setMessage('Signature is required.'); return; }
    if (!selectedPackageIds.length) { setFailed(true); setMessage('Select at least one package.'); return; }
    const selected = packages.filter(p => selectedPackageIds.includes(p.id));
    const normalize = (value: string | null) => (value || '').trim().toLowerCase();
    if (selected.length !== selectedPackageIds.length || selected.some(p => normalize(p.recipient_name) !== normalize(selected[0].recipient_name)) || new Set(selected.map(p => normalize(p.recipient_email)).filter(Boolean)).size > 1 || (payload.addressee_name && normalize(payload.addressee_name) !== normalize(selected[0].recipient_name))) {
      setFailed(true); setMessage('Selected packages must belong to the same addressee. Check the addressee name.'); return;
    }
    const customPayload = dynamic.prepareSubmission();
    if (!customPayload) return;
    busy.current = true; setSaving(true);
    let uploadedPath: string | null = null;
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error('Sign in with an authorized mailroom account first.');
      if (hasSignature && pad) {
        const blob = await (await fetch(pad.toDataURL('image/png'))).blob();
        const path = `${auth.user.id}/${crypto.randomUUID()}.png`;
        const { error: uploadError } = await supabase.storage.from('external-pickup-signatures').upload(path, blob, { contentType: 'image/png', upsert: false });
        if (uploadError) throw uploadError;
        uploadedPath = path;
      }
      const { error: insertError } = await supabase.rpc('submit_external_pickup', {
        ...customPayload,
        p_package_ids: selectedPackageIds,
        p_addressee_name: payload.addressee_name || packages.find(p => p.id === selectedPackageIds[0])?.recipient_name || null,
        p_department: payload.department || null,
        p_building: payload.building || null,
        p_room_number: payload.room_number || null,
        p_email: payload.email || null,
        p_signature_url: uploadedPath,
      });
      if (insertError) throw insertError;
      dynamic.reset(); setMediaReset(n => n + 1);
      setValues({ ...EMPTY }); pad?.clear();
      setSelectedPackageIds([]); setSearch('');
      await loadPackages();
      setMessage('Pickup recorded successfully. Date and time saved automatically.');
      try { await onSaved?.(); } catch (err) { console.error('Pickup saved; refresh failed', err); }
    } catch (err) {
      setFailed(true);
      setMessage((err as { message?: string })?.message || 'Unable to save pickup.');
      if (uploadedPath) console.error('Signature uploaded but pickup not confirmed; manager should check for orphan file:', uploadedPath);
    } finally { busy.current = false; setSaving(false); }
  }

  const inputClass = 'w-full rounded-lg border border-gray-400 bg-white p-3 text-gray-900';
  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border bg-white p-6 text-gray-900 shadow-sm">
      <h2 className="text-xl font-bold">{configuration.form_name || 'External Package Pickup'}</h2>
      <p className="text-sm text-gray-600">Complete the available information.</p>
      <fieldset disabled={saving} className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="font-bold">Select Pending Packages ({selectedPackageIds.length} selected)</label>
            <button type="button" disabled={packagesLoading || mediaBusy} className="text-sm text-blue-700 underline" onClick={() => { setSelectedPackageIds([]); setValues({...EMPTY}); dynamic.reset(); setMediaReset(n => n + 1); padRef.current?.clear(); void loadPackages(); }}>Refresh</button>
          </div>
          <input className={inputClass} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search addressee, tracking number, company or building..." />
          <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border-2 border-gray-300 bg-gray-50 p-3">
            {packagesLoading ? <p>Loading packages...</p> : packagesError ? <p className="text-red-700">{packagesError}</p> : filteredPackages.length === 0 ? <p>No matching pending packages.</p> : filteredPackages.map(pkg => (
              <label key={pkg.id} className="flex items-start gap-3 border-b p-3 last:border-b-0 cursor-pointer">
                <input type="checkbox" className="mt-1 h-5 w-5" checked={selectedPackageIds.includes(pkg.id)} onChange={() => togglePackage(pkg)} />
                <div><p className="font-bold text-blue-950">{pkg.recipient_name}</p><p className="text-sm">{pkg.building} {pkg.room_number} · {pkg.carrier}</p><p className="text-sm font-mono">{pkg.tracking_number}</p><p className="text-sm font-bold text-blue-800">{pkg.internal_tracking_number}</p></div>
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {KEYS.map(key => {
            const f = fields.find(item => item.field_key === key);
            if (!f) return null;
            return <label key={key} className={key === 'addressee_name' || key === 'email' ? 'sm:col-span-2' : ''}>
              <span className="mb-1 block font-semibold">{f.field_label || LABELS[key]}{f.required ? ' *' : ''}</span>
              {key === 'department' || key === 'building' ? (
                <select className={inputClass} value={values[key]} required={f.required} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))}>
                  <option value="">Select {LABELS[key].toLowerCase()}</option>
                  {f.options.filter(o => o.active).sort((a,b) => a.display_order-b.display_order).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : <input className={inputClass} type={key === 'email' ? 'email' : 'text'} value={values[key]} required={f.required} placeholder={f.placeholder ?? (key === 'room_number' ? 'e.g. 204B' : LABELS[key])} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))} />}
              {f.help_text && <span className="text-xs text-gray-500">{f.help_text}</span>}
            </label>;
          })}
        </div>
        <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
          {signatureVisible && <div>
            <p className="mb-2 font-semibold">{signature?.field_label || 'Signature'}{signature?.required ? ' *' : ''}</p>
            <canvas ref={canvasRef} aria-label="Signature pad" className="block h-40 w-full touch-none rounded-lg border border-gray-400 bg-white" />
            <button type="button" onClick={() => padRef.current?.clear()} className="mt-2 text-sm text-blue-700 underline">Clear signature</button>
          </div>}
          <div className="self-center"><p className="font-semibold">Pickup Policy</p><p className="mt-1 text-sm">Only the addressee is authorized to pick up their package.</p></div>
        </div>
        <div key={mediaReset} className="space-y-4">
          {configuration.sections.filter(section => section.visible).sort((a,b) => a.display_order-b.display_order).map(section => (
            <DynamicSection key={section.section_key} section={section} values={dynamic.values} errors={dynamic.errors} onChange={dynamic.setValue} disabled={saving} renderField={renderCustomField} />
          ))}
        </div>
        {dynamic.errors._form && <p role="alert" className="text-red-700">{dynamic.errors._form}</p>}
        <p className="text-sm text-gray-500">Date and time automatically recorded upon submission (HST).</p>
        <button type="submit" disabled={saving || mediaBusy || packagesLoading || !selectedPackageIds.length} className="w-full rounded-lg bg-green-700 p-3 font-bold text-white disabled:opacity-50">{saving ? 'Saving...' : 'Confirm Batch Pickup'}</button>
      </fieldset>
      {message && <p role="status" className={failed ? 'text-red-700' : 'text-green-700'}>{message}</p>}
    </form>
  );
}
