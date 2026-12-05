'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry } from '@/types/mailroom';
import { compressImage } from '@/lib/media';
import { useDynamicForm } from '@/hooks/useDynamicForm';
import type { FormConfiguration } from '@/types/formConfig';
import DynamicSection from './forms/DynamicSection';
import DynamicField, { type DynamicFieldProps } from './forms/DynamicField';
import DynamicRosterField from './forms/DynamicRosterField';
import DynamicMediaField from './forms/DynamicMediaField';
import { useFormConfiguration } from '@/hooks/useFormConfiguration';

const CAMPUS_BUILDINGS = [
  'Alani',
  'Iliahi',
  'Ilima',
  'Kalia',
  'Kokio',
  'Koa',
  'Kopiko',
  'Lama Library',
  'Maile',
  'Mamane',
  'Manono',
  'Mokihana',
  'Naio',
  'Ohelo',
  'Ohia',
  'Olapa',
  'Olopua',
  'Olona',
  'Kauila',
  'Other',
];
const MAX_INTAKE_PHOTOS = 4;
const PENDING_SECURITY_INTAKES_KEY = 'mailroom_pending_security_intakes_v1';
interface SecurityGuard { id: string; name: string; }

interface Props {
  directory: DirectoryEntry[];
  onSaved: () => Promise<void> | void;
}

function formatUnattendedNotes(rawNotes: string): string {
  const trimmed = rawNotes.trim();
  if (!trimmed) return '[UNATTENDED PACKAGE] Left unattended; logged by Security Guard.';
  if (/unattended/i.test(trimmed)) return trimmed;
  return `[UNATTENDED PACKAGE] ${trimmed}`;
}

async function notifyMailroom(payload: Record<string, unknown>) {
  const response = await fetch('/api/send-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, type: 'unattended_intake', is_unattended: true }),
  });
  if (!response.ok) throw new Error(`Notification failed (${response.status}): ${await response.text()}`);
}

export default function SecurityGuardTab(props: Props) {
  const { configuration, loading, error } = useFormConfiguration('security_guard');
  if (!configuration?.enabled) return <p role="alert">{loading ? 'Loading configuration…' : error || 'Sign in to load the published security report form.'}</p>;
  return <ConfiguredGuard key={`${configuration.form_key}:${configuration.version}`} {...props} configuration={configuration} />;
}
function ConfiguredGuard({ onSaved, configuration }: Props & { configuration: FormConfiguration }) {
  const dynamic = useDynamicForm(configuration);
  const busyFields = useRef(new Set<string>());
  const [mediaBusy, setMediaBusy] = useState(false);
  const submitLock = useRef(false);
  const [mediaReset, setMediaReset] = useState(0);
  function renderCustomField(props: DynamicFieldProps) {
    if (['staff_selector', 'security_guard_selector'].includes(props.field.field_type)) return <DynamicRosterField {...props} />;
    if (['photo', 'signature', 'file'].includes(props.field.field_type)) return <DynamicMediaField {...props} getSubmissionId={dynamic.getSubmissionId} onBusyChange={busy => {
      if (busy) busyFields.current.add(props.field.field_key); else busyFields.current.delete(props.field.field_key);
      setMediaBusy(busyFields.current.size > 0);
    }} />;
    return <DynamicField {...props} />;
  }
  const configFields = configuration?.sections.flatMap((section) => section.fields) ?? [];
  const field = (key: string) => configFields.find((item) => item.field_key === key);
  const label = (key: string, fallback: string) => field(key)?.field_label || fallback;
  const placeholder = (key: string, fallback: string) => field(key)?.placeholder ?? fallback;
  const keyboard = (key: string) => {
    const mode = field(key)?.keyboard_type;
    return mode === 'default' ? undefined : mode;
  };
  const options = (key: string, fallback: string[]) => {
    const configured = field(key);
    const items = configured
      ? configured.options.filter((item) => item.active).sort((a, b) => a.display_order - b.display_order)
      : fallback.map((value) => ({ label: value, value }));
    return items;
  };
  const foundBuildingOptions = options('found_building', CAMPUS_BUILDINGS);

  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof window !== 'undefined' ? window.navigator.onLine : true
  );
  const [queuedCount, setQueuedCount] = useState(0);
  const [guardError, setGuardError] = useState('');

  const [guards, setGuards] = useState<SecurityGuard[]>([]);
  const [selectedGuard, setSelectedGuard] = useState('');
  const [notes, setNotes] = useState('');
  const [foundBuilding, setFoundBuilding] = useState('');
  const [otherBuilding, setOtherBuilding] = useState('');
  const [foundLocation, setFoundLocation] = useState('');
  const [storedLocation, setStoredLocation] = useState('');

  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const previewsRef = useRef<string[]>([]);

  useEffect(() => {
    let active = true;
    async function loadGuards() {
      try {
        const { data, error } = await supabase.from('security_guards').select('id,name').eq('active', true).order('name');
        if (error) throw error;
        if (!active) return;
        setGuards(data || []);
        setSelectedGuard(prev => data?.some(g => g.id === prev) ? prev : '');
        setGuardError(data?.length ? '' : 'No active guards. Ask a manager to add your name.');
      } catch (err) { if (active) setGuardError('Unable to load guard roster.'); }
    }
    const online = () => { setIsOnline(true); void loadGuards(); };
    const offline = () => setIsOnline(false);
    void loadGuards();
    try { const jobs = JSON.parse(localStorage.getItem(PENDING_SECURITY_INTAKES_KEY) || '[]'); setQueuedCount(Array.isArray(jobs) ? jobs.length : 0); } catch {}
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', loadGuards);
    return () => { active = false; window.removeEventListener('online', online); window.removeEventListener('offline', offline); window.removeEventListener('focus', loadGuards); };
  }, []);

  useEffect(() => {
    previewsRef.current = photoPreviews;
  }, [photoPreviews]);

  useEffect(() => {
    return () => {
      previewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function syncPhotoPreviews(files: File[]) {
    previewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    const nextPreviews = files.map((file) => URL.createObjectURL(file));
    setPhotoFiles(files);
    setPhotoPreviews(nextPreviews);
  }

  function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;

    const merged = [...photoFiles, ...picked].slice(0, MAX_INTAKE_PHOTOS);
    if (photoFiles.length + picked.length > MAX_INTAKE_PHOTOS) {
      alert(`Up to ${MAX_INTAKE_PHOTOS} intake photos are allowed per package.`);
    }

    syncPhotoPreviews(merged);
    if (photoInputRef.current) photoInputRef.current.value = '';
  }

  function removePhoto(indexToRemove: number) {
    const updated = photoFiles.filter((_, idx) => idx !== indexToRemove);
    syncPhotoPreviews(updated);
  }

  function resetForm() {
    dynamic.reset();
    setMediaReset(n => n + 1);
    setNotes('');
    setFoundBuilding('');
    setOtherBuilding('');
    setFoundLocation('');
    setStoredLocation('');
    syncPhotoPreviews([]);
    if (photoInputRef.current) photoInputRef.current.value = '';
  }

  async function handleSecurityIntake(e: React.FormEvent) {
    e.preventDefault();
    if (!foundBuildingOptions.some(item => item.value === foundBuilding)) {
      alert('Please select available building options.');
      return;
    }
    const finalFoundBuilding = foundBuilding === 'Other' ? otherBuilding.trim() : foundBuilding;
    if (!finalFoundBuilding || !foundLocation.trim()) {
      alert('Please enter the building and exact location found.');
      return;
    }
    const guard = guards.find(g => g.id === selectedGuard);
    if (!guard) { alert('Select an active security guard.'); return; }
    if (submitLock.current || busyFields.current.size) return;
    if (!navigator.onLine || !isOnline) { alert('Reconnect before submitting. Your entries remain on screen.'); return; }
    const payload = dynamic.prepareSubmission();
    if (!payload) return;
    submitLock.current = true;
    setLoading(true);
    try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) throw new Error('Sign in before submitting.');
    const finalNotes = formatUnattendedNotes(notes);
    const nowIso = new Date().toISOString();
    const compressedPhotos = await Promise.all(photoFiles.map(async file => ({ blob: await compressImage(file) })));
    const uploadedPhotoUrls: string[] = [];
    for (let i = 0; i < compressedPhotos.length; i++) {
      const { blob } = compressedPhotos[i];
      const fileName = `security-${Date.now()}-${i + 1}-${Math.random()
        .toString(36)
        .substring(2, 7)}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from('package-photos')
        .upload(fileName, blob, { contentType: 'image/jpeg' });

      if (uploadError) {
        alert('Photo upload error: ' + uploadError.message);
        setLoading(false);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('package-photos')
        .getPublicUrl(fileName);
      uploadedPhotoUrls.push(publicUrlData.publicUrl);
    }

    const primaryPhotoUrl = uploadedPhotoUrls[0] ?? null;

    const { data: packageId, error } = await supabase.rpc('submit_security_guard_report', {
      p_guard_id: guard.id,
      p_found_building: finalFoundBuilding,
      p_found_location: foundLocation.trim(),
      p_stored_location: storedLocation.trim(),
      p_notes: finalNotes,
      p_photo_urls: uploadedPhotoUrls,
      ...payload,
    });
    if (error) throw error;
    let internalNumber = '';
    try {
      const result = await supabase.from('packages').select('internal_tracking_number').eq('id', packageId).single();
      if (!result.error) internalNumber = result.data?.internal_tracking_number || '';
    } catch (err) { console.error('Report saved; tracking lookup failed:', err); }
    let emailSent = false;
    try {
      await notifyMailroom({
        recipient_name: 'Unknown',
        timestamp: nowIso,
        packages: [{
          internal_tracking_number: internalNumber,
          tracking_number: '',
          carrier: 'Unknown',
          building: finalFoundBuilding,
          room_number: '',
          found_building: finalFoundBuilding,
          found_location: foundLocation.trim(),
          stored_location: storedLocation.trim(),
          received_by: guard.name,
          review_status: 'Awaiting Review',
          notes: finalNotes,
          photo_url: primaryPhotoUrl,
        }],
      });
      emailSent = true;
    } catch (err) { console.error('Mailroom notification failed:', err); }
    resetForm();
    alert(`Report saved: ${internalNumber || 'Tracking number unavailable'}. ${emailSent ? 'Mailroom notification accepted.' : 'Email failed. Notify the mailroom manually; do not resubmit.'}`);
    try { await onSaved(); } catch (err) { console.error('Report saved; refresh failed:', err); }
    } catch (err) {
      console.error(err);
      alert('Unable to complete submission. Check the records before retrying.');
    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSecurityIntake}
      className="space-y-5 bg-white p-7 rounded-xl shadow-lg border border-gray-200"
    >
      <div className="flex flex-wrap justify-between items-center gap-3 border-b pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xl font-extrabold text-gray-900">Report Unattended Mail</h2>
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-rose-100 text-rose-900">
            Awaiting Review
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
              isOnline
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {isOnline ? 'Online' : 'Offline — reconnect to submit'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {queuedCount > 0 && <p className="text-sm text-amber-800">{queuedCount} legacy queued reports retained locally; sync paused. Contact a manager.</p>}
          <span className="text-sm font-semibold text-gray-600 bg-gray-100 px-2.5 py-1 rounded">
            Auto-timestamped
          </span>
        </div>
      </div>

      <fieldset disabled={loading} className="space-y-5">
      {/* Security Guard Name Dropdown */}
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('received_by', 'Security Guard Name')} *
        </label>
        <select
          value={selectedGuard}
          onChange={(e) => setSelectedGuard(e.target.value)}
          required
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
        >
          <option value="" disabled>Select your name</option>
          {guards.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>

        {guardError && <p role="alert" className="text-red-700 text-sm">{guardError}</p>}
      </div>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="text-lg font-bold">1. Where did you find it?</h3>
        <label className="block font-bold">{label('found_building', 'Building Found')} *</label>
        <select required value={foundBuilding} onChange={e => setFoundBuilding(e.target.value)} className="w-full rounded-lg border p-3">
          <option value="">Select building</option>
          {foundBuilding && !foundBuildingOptions.some(item => item.value === foundBuilding) && <option value={foundBuilding} disabled>Choose an available building</option>}
          {foundBuildingOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        {foundBuilding === 'Other' && <input required value={otherBuilding} onChange={e => setOtherBuilding(e.target.value)} placeholder="Specify building or outdoor area" className="w-full rounded-lg border p-3" />}
        <label className="block font-bold">{label('found_location', 'Exact Location Found')} *</label>
        <input required value={foundLocation} onChange={e => setFoundLocation(e.target.value)} placeholder={placeholder('found_location', 'e.g. Outside Room 205')} inputMode={keyboard('found_location')} className="w-full rounded-lg border p-3" />
        <label className="block font-bold">{label('stored_location', 'Where is the package now?')} (Optional)</label>
        <input value={storedLocation} onChange={e => setStoredLocation(e.target.value)} placeholder={placeholder('stored_location', 'e.g. Security office')} inputMode={keyboard('stored_location')} className="w-full rounded-lg border p-3" />
      </section>
      <p className="rounded-lg bg-blue-50 p-3 text-sm">Mailroom staff will complete package intake. Internal tracking is assigned automatically when saved.</p>
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('notes', 'Additional Notes')} (Optional)
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder={placeholder('notes', 'Any additional information?')} inputMode={keyboard('notes')}
        />
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('intake_photos', 'Evidence Photos')} (Optional, up to {MAX_INTAKE_PHOTOS} — {photoFiles.length} added)
        </label>
        <input
          type="file"
          accept="image/*"
          multiple
          capture="environment"
          ref={photoInputRef}
          onChange={handlePhotoSelect}
          className="block w-full text-base font-semibold text-gray-800 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-bold file:bg-blue-100 file:text-blue-900 hover:file:bg-blue-200 cursor-pointer"
        />
        {photoPreviews.length > 0 && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {photoPreviews.map((src, idx) => (
              <div
                key={src}
                className="relative rounded-lg border-2 border-gray-300 bg-gray-50 p-1.5 shadow-sm"
              >
                <img
                  src={src}
                  alt={`Package preview ${idx + 1}`}
                  className="h-28 w-full rounded-md object-cover"
                />
                <div className="mt-1 flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-gray-700">Photo {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removePhoto(idx)}
                    className="text-xs font-bold text-red-700 hover:text-red-900 underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div key={mediaReset} className="space-y-4">
        {configuration.sections.filter(section => section.visible).sort((a,b) => a.display_order-b.display_order).map(section => (
          <DynamicSection key={section.section_key} section={section} values={dynamic.values} errors={dynamic.errors} onChange={dynamic.setValue} disabled={loading || !isOnline} renderField={renderCustomField} />
        ))}
      </div>
      {dynamic.errors._form && <p role="alert" className="text-red-700">{dynamic.errors._form}</p>}
      </fieldset>
      <button
        type="submit"
        disabled={loading || mediaBusy || !isOnline || !selectedGuard}
        className="w-full bg-blue-700 hover:bg-blue-800 text-white p-3.5 rounded-xl font-bold text-lg shadow-md transition-all"
      >
        {loading
          ? 'Saving Unattended Package...'
          : isOnline
            ? 'Submit Unattended Mail Report'
            : 'Reconnect to Submit Report'}
      </button>
    </form>
  );
}