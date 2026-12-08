'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry, PackageItem } from '@/types/mailroom';
import { compressImage } from '@/lib/media';
import EmailLookupInput from './EmailLookupInput';
import SignaturePad from 'signature_pad';
import { saveToDirectory } from '@/lib/directory';
import { useFormConfiguration } from '@/hooks/useFormConfiguration';

import { useDynamicForm } from '@/hooks/useDynamicForm';
import type { FormConfiguration } from '@/types/formConfig';
import ConfiguredLayout from './forms/ConfiguredLayout';
import DynamicField, { type DynamicFieldProps } from './forms/DynamicField';
import DynamicRosterField from './forms/DynamicRosterField';
import DynamicMediaField from './forms/DynamicMediaField';

const POSITIONS = ['Student Assistant', 'Faculty', 'Staff', 'Administration', 'Vendor', 'Academics', 'Other'];
const MAX_DELIVERY_PHOTOS = 4;
const PENDING_DELIVERIES_KEY = 'mailroom_pending_deliveries_v1';
const CACHED_PACKAGES_KEY = 'mailroom_cached_packages_v1';
const CACHED_DIRECTORY_KEY = 'mailroom_cached_directory_v1';

interface StaffMember { id: string; name: string; position: string; }
type DeliveryPackage = PackageItem & { internal_tracking_number?: string | null };

interface QueuedDeliveryJob {
  id: string;
  createdAt: string;
  deliveredIso: string;
  packageIds: string[];
  recipientName: string;
  pickedUpBy: string | null;
  recipientEmail: string;
  recipientPosition: string | null;
  deliveredBy: string;
  deliveredByStaffId?: string;
  deliveredByPosition?: string;
  notes: string | null;
  signatureDataUrl: string | null;
  photoDataUrls: string[];
  emailPayload: {
    type: 'delivery';
    recipient_email: string;
    recipient_name: string;
    signed_by: string | null;
    recipient_position: string | null;
    notes: string | null;
    timestamp: string;
    packages: {
      tracking_number: string;
      carrier: string;
      building: string;
      room_number?: string | null;
      notes?: string | null;
      photo_url?: string | null;
    }[];
  } | null;
  directoryEntry?: {
    name: string;
    email: string;
    building?: string;
    room_number?: string | null;
    position?: string;
  };
}

interface Props {
  packages: PackageItem[];
  directory: DirectoryEntry[];
  onSaved: () => Promise<void> | void;
}

function readQueuedDeliveries(): QueuedDeliveryJob[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_DELIVERIES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function DeliveryTab(props: Props) {
  const { configuration, loading, error } = useFormConfiguration('delivery');
  if (!configuration?.enabled) return <p role="alert" className="p-4 text-gray-700">{loading ? 'Loading delivery configuration…' : error || 'Ask a manager to publish the delivery configuration.'}</p>;
  return <ConfiguredDelivery key={`${configuration.form_key}:${configuration.version}`} {...props} configuration={configuration} />;
}

function ConfiguredDelivery({ packages, directory, onSaved, configuration }: Props & { configuration: FormConfiguration }) {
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
  const visibleKeys = new Set(configuration.sections.filter(section => section.visible).flatMap(section => section.fields.filter(f => f.visible && f.is_system).map(f => f.field_key)));
  const field = (key: string) => configFields.find((item) => item.field_key === key);
  const label = (key: string, fallback: string) => field(key)?.field_label || fallback;
  const placeholder = (key: string, fallback: string) => field(key)?.placeholder ?? fallback;
  const keyboard = (key: string) => {
    const mode = field(key)?.keyboard_type;
    return mode === 'default' ? undefined : mode;
  };
  const positionField = field('recipient_position');
  const positionOptions = positionField
    ? positionField.options.filter((item) => item.active)
        .sort((a, b) => a.display_order - b.display_order)
    : POSITIONS.map((value) => ({ label: value, value }));
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [queuedJobs, setQueuedJobs] = useState<QueuedDeliveryJob[]>([]);

  const [localPackages, setLocalPackages] = useState<DeliveryPackage[]>(packages);
  const [localDirectory, setLocalDirectory] = useState<DirectoryEntry[]>(directory);

  const [deliverySearch, setDeliverySearch] = useState('');
  const [deliveryRecipient, setDeliveryRecipient] = useState('');
  const [deliveryEmail, setDeliveryEmail] = useState('');
  const [deliveryPosition, setDeliveryPosition] = useState('');
  const [staffId, setStaffId] = useState('');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState('');
  const selectedStaff = staff.find((member) => member.id === staffId);

  async function loadStaff() {
    if (!navigator.onLine) { setStaffLoading(false); return; }
    setStaffLoading(true);
    setStaffError('');
    try {
      const { data, error } = await supabase.from('mailroom_staff')
        .select('id, name, position').eq('active', true).order('name');
      if (error) throw error;
      setStaff(data || []);
      if (!data?.length) setStaffError('No active staff available. Contact a manager.');
    } catch (error) {
      if (navigator.onLine) setStaff([]);
      setStaffError('Unable to load staff: ' + (error as { message?: string })?.message);
    } finally { setStaffLoading(false); }
  }

  useEffect(() => {
    setIsOnline(navigator.onLine);
    void loadStaff();
    const refresh = () => { void loadStaff(); };
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [selectedPackageIds, setSelectedPackageIds] = useState<string[]>([]);

  const signaturePadRef = useRef<SignaturePad | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [deliveryPhotoFiles, setDeliveryPhotoFiles] = useState<File[]>([]);
  const [deliveryPhotoPreviews, setDeliveryPhotoPreviews] = useState<string[]>([]);
  const deliveryPhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const initialQueue = readQueuedDeliveries();
    setQueuedJobs(initialQueue);

    if (navigator.onLine || packages.length > 0) {
      setLocalPackages(packages);
      window.localStorage.setItem(CACHED_PACKAGES_KEY, JSON.stringify(packages));
    } else {
      const cachedPkgs = window.localStorage.getItem(CACHED_PACKAGES_KEY);
      if (cachedPkgs) {
        try {
          setLocalPackages(JSON.parse(cachedPkgs));
        } catch {
          // ignore malformed cache
        }
      }
    }

    if (directory.length > 0) {
      setLocalDirectory(directory);
      window.localStorage.setItem(CACHED_DIRECTORY_KEY, JSON.stringify(directory));
    } else {
      const cachedDir = window.localStorage.getItem(CACHED_DIRECTORY_KEY);
      if (cachedDir) {
        try {
          setLocalDirectory(JSON.parse(cachedDir));
        } catch {
          // ignore malformed cache
        }
      }
    }
  }, [packages, directory]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    function handleOnline() {
      setIsOnline(true);

    }
    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    function resizeCanvas() {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const existingData = signaturePadRef.current?.toData();

      canvas.width = Math.floor(rect.width * ratio);
      canvas.height = Math.floor(rect.height * ratio);

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      }

      if (!signaturePadRef.current) {
        signaturePadRef.current = new SignaturePad(canvas, {
          penColor: 'rgb(15, 23, 42)',
          minWidth: 2,
          maxWidth: 4,
        });
      } else {
        signaturePadRef.current.clear();
        if (existingData && existingData.length > 0) {
          signaturePadRef.current.fromData(existingData);
        }
      }
    }

    const timer = setTimeout(resizeCanvas, 50);
    window.addEventListener('resize', resizeCanvas);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, []);

  function syncPhotoPreviews(files: File[]) {
    setDeliveryPhotoFiles(files);
    setDeliveryPhotoPreviews(files.map((file) => URL.createObjectURL(file)));
  }

  function handleDeliveryPhotosSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;

    const merged = [...deliveryPhotoFiles, ...picked].slice(0, MAX_DELIVERY_PHOTOS);
    if (deliveryPhotoFiles.length + picked.length > MAX_DELIVERY_PHOTOS) {
      alert(`Up to ${MAX_DELIVERY_PHOTOS} delivery/damage photos are allowed per delivery.`);
    }

    syncPhotoPreviews(merged);
    if (deliveryPhotoInputRef.current) deliveryPhotoInputRef.current.value = '';
  }

  function removeDeliveryPhoto(indexToRemove: number) {
    const updated = deliveryPhotoFiles.filter((_, idx) => idx !== indexToRemove);
    syncPhotoPreviews(updated);
  }

  function resetForm() {
    dynamic.reset();
    setMediaReset(n => n + 1);
    setDeliveryPhotoFiles([]);
    setDeliveryPhotoPreviews([]);
    if (deliveryPhotoInputRef.current) deliveryPhotoInputRef.current.value = '';
    setSelectedPackageIds([]);
    setDeliveryRecipient('');
    setDeliveryEmail('');
    setDeliveryPosition('');
    setDeliveryNotes('');
    setDeliverySearch('');
    signaturePadRef.current?.clear();
  }

  async function handleDeliveryCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (submitLock.current || busyFields.current.size) return;
    if (!navigator.onLine || !isOnline) { alert("Reconnect before saving delivery."); return; }
    const requiredValues: Record<string, boolean> = {
      recipient_email: !!deliveryEmail.trim(), picked_up_by: !!deliveryRecipient.trim(),
      recipient_position: !!deliveryPosition.trim(), delivery_notes: !!deliveryNotes.trim(),
      delivery_photos: deliveryPhotoFiles.length > 0,
      signature: !!signaturePadRef.current && !signaturePadRef.current.isEmpty(),
    };
    for (const [key, present] of Object.entries(requiredValues)) {
      if (visibleKeys.has(key) && field(key)?.required && !present) {
        alert(`${label(key, key)} is required.`); return;
      }
    }
    const payload = dynamic.prepareSubmission();
    if (!payload) return;
    if (!selectedStaff) { alert('Select a delivering staff member first.'); return; }
    if (selectedPackageIds.length === 0) {
      alert('Please select at least one package to deliver.');
      return;
    }

    submitLock.current = true;
    setLoading(true);
    try {
    const hasSignature = signaturePadRef.current && !signaturePadRef.current.isEmpty();
    const signatureDataUrl = hasSignature ? (signaturePadRef.current?.toDataURL() ?? null) : null;
    const deliveredIso = new Date().toISOString();
    const selectedList = localPackages.filter((p) => selectedPackageIds.includes(p.id));
    if (selectedList.length !== selectedPackageIds.length || selectedList.some(p => p.status !== 'Pending')) throw new Error('Refresh and select pending packages again.');
    const names = new Set(selectedList.map(p => p.recipient_name.trim().toLowerCase()));
    const emails = new Set(selectedList.map(p => p.recipient_email?.trim().toLowerCase()).filter(Boolean));
    if (names.size !== 1 || emails.size > 1) throw new Error('Select packages for the same addressee only.');
    const resolvedRecipientName = selectedList[0]?.recipient_name || 'Unspecified Recipient';
    const resolvedPickedUpBy = deliveryRecipient.trim() || null;
    const resolvedPosition = deliveryPosition.trim() || null;
    const resolvedNotes = deliveryNotes.trim() || null;

    const compressedPhotos: { blob: Blob }[] = [];
    for (const file of deliveryPhotoFiles) {
      const compressedBlob = await compressImage(file);
      compressedPhotos.push({ blob: compressedBlob });
    }

    if (!navigator.onLine) throw new Error('Connection lost. Reconnect before saving.');

    const uploadedPhotoUrls: string[] = [];
    for (let i = 0; i < compressedPhotos.length; i++) {
      const { blob } = compressedPhotos[i];
      const fileName = `delivery-${Date.now()}-${i + 1}-${Math.random().toString(36).substring(2, 7)}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from('package-photos')
        .upload(fileName, blob, { contentType: 'image/jpeg' });

      if (uploadError) {
        alert('Delivery photo upload error: ' + uploadError.message);
        setLoading(false);
        return;
      }

      const { data: publicURLData } = supabase.storage
        .from('package-photos')
        .getPublicUrl(fileName);

      uploadedPhotoUrls.push(publicURLData.publicUrl);
    }

    const { error: deliveryError } = await supabase.rpc('submit_package_delivery', {
      p_package_ids: selectedPackageIds,
      p_recipient_name: resolvedRecipientName,
      p_picked_up_by: resolvedPickedUpBy,
      p_recipient_position: resolvedPosition,
      p_staff_id: selectedStaff.id,
      p_notes: resolvedNotes,
      p_signature_url: signatureDataUrl,
      p_photo_urls: uploadedPhotoUrls,
      ...payload,
    });
    if (deliveryError) throw deliveryError;
    setLocalPackages(prev => prev.filter(p => !selectedPackageIds.includes(p.id)));

    let emailSent = false;
    if (deliveryEmail.trim()) {
      const originalRecipientName = selectedList[0]?.recipient_name || resolvedRecipientName;

      if (deliveryRecipient.trim()) {
        try { await saveToDirectory({
          name: deliveryRecipient.trim(),
          email: deliveryEmail,
          building: selectedList[0]?.building,
          room_number: selectedList[0]?.room_number,
          position: resolvedPosition ?? undefined,
        }); } catch (err) { console.error("Delivery saved; directory update failed", err); }
      }

      const pickedUpPackages = selectedList.map((p) => ({
        tracking_number: p.tracking_number,
        carrier: `${p.carrier || ''} ${p.carrier_type ? `(${p.carrier_type})` : ''}`.trim(),
        building: p.building,
        room_number: p.room_number,
        notes: p.notes,
        photo_url: p.photo_url,
      }));

      try {
        const response = await fetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'delivery',
            recipient_email: deliveryEmail,
            recipient_name: originalRecipientName,
            signed_by: deliveryRecipient.trim() || null,
            recipient_position: resolvedPosition,
            notes: resolvedNotes,
            timestamp: deliveredIso,
            packages: pickedUpPackages,
          }),
        });
        emailSent = response.ok;
      } catch (err) {
        console.error('Failed to send pickup confirmation email:', err);
      }
    }

    setLoading(false);
    alert(
      deliveryEmail.trim()
        ? (emailSent ? 'Batch delivery saved and email confirmation sent!' : 'Batch delivery saved, but email confirmation failed. Do not resubmit.')
        : 'Batch delivery saved successfully!'
    );
    resetForm();
    try { await onSaved(); } catch (err) { console.error("Delivery saved; refresh failed", err); }
    } catch (err) { alert("Delivery could not complete: " + ((err as {message?: string})?.message || String(err))); }
    finally { submitLock.current = false; setLoading(false); }
  }

  const pendingPackages = localPackages.filter((p) => {
    if (p.status !== 'Pending') return false;
    const q = deliverySearch.toLowerCase();
    return (
      p.recipient_name?.toLowerCase().includes(q) ||
      p.tracking_number?.toLowerCase().includes(q) ||
      p.internal_tracking_number?.toLowerCase().includes(q) ||
      p.building?.toLowerCase().includes(q)
    );
  });

  if (['package_ids', 'delivered_by', 'signature'].some(key => !visibleKeys.has(key))) return <p role="alert">Delivery configuration is missing an essential field. Ask a manager to restore it.</p>;

  return (
    <form onSubmit={handleDeliveryCheckout} className="space-y-6 bg-white p-7 rounded-xl shadow-lg border border-gray-200">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-extrabold text-gray-900">Batch Pickup &amp; Signature</h2>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
              isOnline
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {isOnline ? 'Online' : 'Offline — reconnect to save'}
          </span>
        </div>

        {queuedJobs.length > 0 && <p role="status" className="text-sm text-amber-800">{queuedJobs.length} legacy queued delivery(s) preserved locally. Migration required before syncing.</p>}
      </div>

      <fieldset disabled={loading} className="min-w-0 space-y-6">
      {visibleKeys.has('recipient_email') && (
        <EmailLookupInput
          directory={localDirectory}
          onSelect={(person) => {
            if (visibleKeys.has('picked_up_by') && !deliveryRecipient.trim()) setDeliveryRecipient(person.name);
            setDeliveryEmail(person.email);
            if (visibleKeys.has('recipient_position') && person.position && !deliveryPosition) setDeliveryPosition(person.position);
          }}
        />
      )}
      <ConfiguredLayout configuration={configuration} disabled={loading || !isOnline}
        renderSystemField={configuredField => {
          switch (configuredField.field_key) {
            case 'delivered_by': return (
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">{label('delivered_by', 'Released By (Staff)')} *</label>
          <select required value={staffId} onChange={(e) => setStaffId(e.target.value)} disabled={staffLoading || loading} className="w-full p-3 border-2 border-gray-400 rounded-lg font-semibold bg-white">
            <option value="">{staffLoading ? 'Loading staff...' : 'Select staff member'}</option>
            {staff.map((member) => <option key={member.id} value={member.id}>{member.name} — {member.position}</option>)}
          </select>
          {staffError && <p className="text-sm text-red-700 mt-2">{staffError}</p>}
          <button type="button" onClick={() => void loadStaff()} disabled={!isOnline || staffLoading || loading} className="text-sm text-blue-700 underline mt-2">Refresh staff roster</button>
          <label className="block text-base font-bold text-gray-900 mt-3 mb-1.5">Staff Position (Auto-filled)</label>
          <input readOnly value={selectedStaff?.position || ''} placeholder="Select staff first" className="w-full p-3 border-2 border-gray-300 rounded-lg bg-gray-100 font-semibold" />
        </div>
            );
            case 'recipient_email': if (['text', 'textarea', 'email', 'dropdown'].includes(configuredField.field_type)) return <DynamicField field={configuredField} value={deliveryEmail} onChange={value => setDeliveryEmail(typeof value === 'string' ? value : '')} disabled={loading || !isOnline} />; return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('recipient_email', 'Addressee Email')} (for automated receipt)
        </label>
        <input
          type="email"
          value={deliveryEmail}
          onChange={(e) => setDeliveryEmail(e.target.value)}
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder={placeholder('recipient_email', 'e.g. jdoe@hawaii.edu')}
            inputMode={keyboard('recipient_email')}
        />
      </div>
            );
            case 'package_ids': return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-2">
          {label('package_ids', 'Select Pending Packages')} ({selectedPackageIds.length} selected):
        </label>
        <input
          type="text"
          value={deliverySearch}
          onChange={(e) => setDeliverySearch(e.target.value)}
          placeholder={placeholder('package_ids', 'Search recipient, building, carrier or internal tracking #...')}
            inputMode={keyboard('package_ids')}
          className="mb-3 w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-gray-50 focus:outline-none"
        />
        <div className="max-h-64 overflow-y-auto border-2 border-gray-300 p-3.5 rounded-xl space-y-3 bg-gray-50/50">
          {pendingPackages.length === 0 ? (
            <p className="text-base font-semibold text-gray-600 text-center py-4">No matching pending packages on shelf.</p>
          ) : (
            pendingPackages.map((pkg) => (
              <label
                key={pkg.id}
                className="flex items-start space-x-3.5 cursor-pointer border-b border-gray-300 pb-3 last:border-b-0 hover:bg-gray-100/80 p-2 rounded-lg transition-colors"
              >
                <input
                  type="checkbox"
                  checked={selectedPackageIds.includes(pkg.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedPackageIds([...selectedPackageIds, pkg.id]);
                      if (visibleKeys.has('picked_up_by') && !deliveryRecipient) setDeliveryRecipient(pkg.recipient_name);
                      if (visibleKeys.has('recipient_email') && !deliveryEmail && pkg.recipient_email) setDeliveryEmail(pkg.recipient_email);
                    } else {
                      setSelectedPackageIds(selectedPackageIds.filter((id) => id !== pkg.id));
                    }
                  }}
                  className="mt-1 h-5 w-5 text-blue-700 rounded border-gray-400 focus:ring-blue-600"
                />
                <div className="text-base flex-1 font-semibold text-gray-900">
                  <div><strong className="text-lg text-blue-950">{pkg.recipient_name}</strong></div>
                  <div className="text-sm font-semibold text-gray-700 mt-0.5">
                    {pkg.building} {pkg.room_number ? `Rm ${pkg.room_number}` : ''} •{' '}
                    <span className="font-mono font-bold text-gray-900">{pkg.tracking_number}</span> ({pkg.carrier} {pkg.carrier_type ? `/ ${pkg.carrier_type}` : ''})
                  </div>
                  {pkg.internal_tracking_number && <div className="text-sm font-bold text-blue-800">Internal: {pkg.internal_tracking_number}</div>}
                  {pkg.notes && (
                    <div className="text-sm font-bold text-amber-800 mt-1">Note: {pkg.notes}</div>
                  )}
                </div>
                {pkg.photo_url && (
                  <a
                    href={pkg.photo_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-bold text-blue-700 underline self-center px-2 py-1 bg-blue-50 rounded"
                  >
                    Photo
                  </a>
                )}
              </label>
            ))
          )}
        </div>
      </div>
            );
            case 'delivery_photos': return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('delivery_photos', 'Delivery / Damage Photos')} (Up to {MAX_DELIVERY_PHOTOS} — {deliveryPhotoFiles.length} added)
        </label>
        <input
          type="file"
          accept="image/*"
          multiple
          capture="environment"
          ref={deliveryPhotoInputRef}
          onChange={handleDeliveryPhotosSelect}
          className="block w-full text-base font-semibold text-gray-800 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-bold file:bg-green-100 file:text-green-900 hover:file:bg-green-200 cursor-pointer"
        />
        {deliveryPhotoPreviews.length > 0 && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {deliveryPhotoPreviews.map((src, idx) => (
              <div key={src} className="relative rounded-lg border-2 border-gray-300 bg-gray-50 p-1.5 shadow-sm">
                <img
                  src={src}
                  alt={`Delivery photo ${idx + 1}`}
                  className="h-28 w-full rounded-md object-cover"
                />
                <div className="mt-1 flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-gray-700">Photo {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeDeliveryPhoto(idx)}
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
            );
            case 'picked_up_by': if (['text', 'textarea', 'email', 'dropdown'].includes(configuredField.field_type)) return <DynamicField field={configuredField} value={deliveryRecipient} onChange={value => setDeliveryRecipient(typeof value === 'string' ? value : '')} disabled={loading || !isOnline} />; return (
          <div>
            <label className="block text-base font-bold text-gray-900 mb-1.5">
              {label('picked_up_by', 'Picked Up By')}
            </label>
            <input
              type="text"
              value={deliveryRecipient}
              onChange={(e) => setDeliveryRecipient(e.target.value)}
              className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
              placeholder={placeholder('picked_up_by', 'Person signing')}
            inputMode={keyboard('picked_up_by')}
            />
          </div>
            );
            case 'recipient_position': return (
          <div>
            <label className="block text-base font-bold text-gray-900 mb-1.5">
              {label('recipient_position', 'Pickup Person’s Position')}
            </label>
            <select
              value={deliveryPosition}
              onChange={(e) => setDeliveryPosition(e.target.value)}
              className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select position</option>
              {deliveryPosition && !positionOptions.some((pos) => pos.value === deliveryPosition) && (
                <option value={deliveryPosition}>{deliveryPosition} (existing selection)</option>
              )}
              {positionOptions.map((pos) => (
                <option key={pos.value} value={pos.value}>{pos.label}</option>
              ))}
            </select>
          </div>
            );
            case 'delivery_notes': if (['text', 'textarea', 'email', 'dropdown'].includes(configuredField.field_type)) return <DynamicField field={configuredField} value={deliveryNotes} onChange={value => setDeliveryNotes(typeof value === 'string' ? value : '')} disabled={loading || !isOnline} />; return (
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">
            {label('delivery_notes', 'Additional Comments')}
          </label>
          <textarea
            rows={3}
            value={deliveryNotes}
            onChange={(e) => setDeliveryNotes(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
            placeholder={placeholder('delivery_notes', 'Any extra delivery notes or drop-off details...')}
            inputMode={keyboard('delivery_notes')}
          />
        </div>
            );
            case 'signature': return (
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">
            {label('signature', 'Recipient Signature')} (One signature for all selected packages)
          </label>
          <div className="border-2 border-gray-400 rounded-xl bg-gray-50 p-3 flex flex-col items-center shadow-inner">
            <div className="w-full h-64 bg-white border-2 border-dashed border-gray-500 rounded-lg overflow-hidden relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 bottom-12 border-b border-dashed border-gray-300"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-6 bottom-5 text-xs font-semibold text-gray-400 select-none"
              >
                Sign above line
              </span>
              <canvas
                ref={canvasRef}
                className="w-full h-full cursor-crosshair touch-none block relative z-10"
              />
            </div>
            <button
              type="button"
              onClick={() => signaturePadRef.current?.clear()}
              className="mt-2.5 text-sm font-bold text-red-700 hover:text-red-900 bg-red-50 px-3 py-1 rounded-md border border-red-200"
            >
              Clear Signature
            </button>
          </div>
        </div>
            );
            default: return null;
          }
        }}
        renderCustomField={configuredField => (
          <div key={`${configuredField.field_key}:${mediaReset}`}>
            {renderCustomField({field: configuredField, value: dynamic.values[configuredField.field_key], error: dynamic.errors[configuredField.field_key], onChange: value => dynamic.setValue(configuredField.field_key, value), disabled: loading || !isOnline})}
          </div>
        )}
      />
      {dynamic.errors._form && <p role="alert" className="text-red-700">{dynamic.errors._form}</p>}
      </fieldset>
      <button
        type="submit"
        disabled={loading || mediaBusy || staffLoading || !selectedStaff || !isOnline}
        className="w-full bg-green-700 hover:bg-green-800 text-white p-3.5 rounded-xl font-bold text-lg shadow-md transition-all"
      >
        {loading
          ? 'Processing...'
          : isOnline
            ? 'Complete Batch Delivery & Send Receipt'
            : 'Reconnect to Save Delivery'}
      </button>
    </form>
  );
}