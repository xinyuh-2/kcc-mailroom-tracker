'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry, PackageItem } from '@/types/mailroom';
import { compressImage } from '@/lib/media';
import EmailLookupInput from './EmailLookupInput';
import SignaturePad from 'signature_pad';
import { saveToDirectory } from '@/lib/directory';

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

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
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

function writeQueuedDeliveries(jobs: QueuedDeliveryJob[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PENDING_DELIVERIES_KEY, JSON.stringify(jobs));
}

export default function DeliveryTab({ packages, directory, onSaved }: Props) {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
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
      if (!data?.length) setStaffError('No active staff available. Sign in with an authorized account or contact a manager.');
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

    if (packages.length > 0) {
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
      void syncQueuedDeliveries();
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

  async function syncQueuedDeliveries() {
    if (typeof window !== 'undefined' && !window.navigator.onLine) return;
    const currentQueue = readQueuedDeliveries();
    if (currentQueue.length === 0) return;

    setSyncing(true);
    const remaining: QueuedDeliveryJob[] = [];

    for (const job of currentQueue) {
      try {
        const uploadedPhotoUrls: string[] = [];

        for (let i = 0; i < job.photoDataUrls.length; i++) {
          const blob = await dataUrlToBlob(job.photoDataUrls[i]);
          const fileName = `delivery-${Date.now()}-${i + 1}-${Math.random()
            .toString(36)
            .substring(2, 7)}.jpg`;
          const { error: uploadError } = await supabase.storage
            .from('package-photos')
            .upload(fileName, blob, { contentType: blob.type || 'image/jpeg' });

          if (uploadError) throw uploadError;

          const { data: publicURLData } = supabase.storage
            .from('package-photos')
            .getPublicUrl(fileName);

          uploadedPhotoUrls.push(publicURLData.publicUrl);
        }

        const { data: deliveryData, error: deliveryError } = await supabase
          .from('deliveries')
          .insert([
            {
              recipient_name: job.recipientName,
              picked_up_by: job.pickedUpBy,
              delivered_by: job.deliveredBy,
              signature_url: job.signatureDataUrl,
              photo_url: uploadedPhotoUrls[0] ?? null,
              photo_urls: uploadedPhotoUrls,
              notes: job.notes,
            },
          ])
          .select()
          .single();

        if (deliveryError) throw deliveryError;

        const { error: updateError } = await supabase
          .from('packages')
          .update({
            delivery_id: deliveryData.id,
            recipient_email: job.recipientEmail,
            recipient_position: job.recipientPosition,
            delivered_by: job.deliveredBy,
            delivered_by_staff_id: job.deliveredByStaffId ?? null,
            delivered_by_position: job.deliveredByPosition ?? null,
            picked_up_by: job.pickedUpBy,
            delivered_at: job.deliveredIso,
            delivery_notes: job.notes,
            status: 'Delivered',
          })
          .in('id', job.packageIds);

        if (updateError) throw updateError;

        if (job.directoryEntry) {
          await saveToDirectory(job.directoryEntry);
        }

        if (job.emailPayload) {
          try {
            await fetch('/api/send-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(job.emailPayload),
            });
          } catch (emailErr) {
            console.error('Failed to send queued pickup confirmation email:', emailErr);
          }
        }
      } catch (err) {
        console.error('Failed to sync queued delivery, keeping in queue:', err);
        remaining.push(job);
      }
    }

    writeQueuedDeliveries(remaining);
    setQueuedJobs(remaining);
    setSyncing(false);

    if (remaining.length < currentQueue.length) {
      await onSaved();
    }
  }

  function resetForm() {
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
    if (!selectedStaff) { alert('Select a delivering staff member first.'); return; }
    const deliveredBy = selectedStaff.name;
    if (selectedPackageIds.length === 0) {
      alert('Please select at least one package to deliver.');
      return;
    }

    setLoading(true);
    const hasSignature = signaturePadRef.current && !signaturePadRef.current.isEmpty();
    const signatureDataUrl = hasSignature ? (signaturePadRef.current?.toDataURL() ?? null) : null;
    const deliveredIso = new Date().toISOString();
    const selectedList = localPackages.filter((p) => selectedPackageIds.includes(p.id));
    const resolvedRecipientName =
      deliveryRecipient.trim() || selectedList[0]?.recipient_name || 'Unspecified Recipient';
    const resolvedPickedUpBy = deliveryRecipient.trim() || null;
    const resolvedPosition = deliveryPosition.trim() || null;
    const resolvedNotes = deliveryNotes.trim() || null;

    const compressedPhotos: { blob: Blob; dataUrl: string }[] = [];
    for (const file of deliveryPhotoFiles) {
      const compressedBlob = await compressImage(file);
      const dataUrl = await blobToDataUrl(compressedBlob);
      compressedPhotos.push({ blob: compressedBlob, dataUrl });
    }

    const offlineNow =
      (typeof window !== 'undefined' && !window.navigator.onLine) || !isOnline;

    if (offlineNow) {
      const job: QueuedDeliveryJob = {
        id: `del-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        deliveredIso,
        packageIds: [...selectedPackageIds],
        recipientName: resolvedRecipientName,
        pickedUpBy: resolvedPickedUpBy,
        recipientEmail: deliveryEmail,
        recipientPosition: resolvedPosition,
        deliveredBy,
        deliveredByStaffId: selectedStaff.id,
        deliveredByPosition: selectedStaff.position,
        notes: resolvedNotes,
        signatureDataUrl,
        photoDataUrls: compressedPhotos.map((item) => item.dataUrl),
        emailPayload: deliveryEmail.trim()
          ? {
              type: 'delivery',
              recipient_email: deliveryEmail,
              recipient_name: selectedList[0]?.recipient_name || resolvedRecipientName,
              signed_by: deliveryRecipient.trim() || null,
              recipient_position: resolvedPosition,
              notes: resolvedNotes,
              timestamp: deliveredIso,
              packages: selectedList.map((p) => ({
                tracking_number: p.tracking_number,
                carrier: `${p.carrier || ''} ${p.carrier_type ? `(${p.carrier_type})` : ''}`.trim(),
                building: p.building,
                room_number: p.room_number,
                notes: p.notes,
                photo_url: p.photo_url,
              })),
            }
          : null,
        directoryEntry:
          deliveryEmail.trim() && deliveryRecipient.trim()
            ? {
                name: deliveryRecipient.trim(),
                email: deliveryEmail,
                building: selectedList[0]?.building,
                room_number: selectedList[0]?.room_number,
                position: resolvedPosition ?? undefined,
              }
            : undefined,
      };

      const nextQueue = [...readQueuedDeliveries(), job];
      writeQueuedDeliveries(nextQueue);
      setQueuedJobs(nextQueue);

      const updatedLocalPkgs = localPackages.map((pkg) =>
        selectedPackageIds.includes(pkg.id)
          ? {
              ...pkg,
              status: 'Delivered' as const,
              delivered_at: deliveredIso,
              delivered_by: deliveredBy,
              picked_up_by: resolvedPickedUpBy,
              delivery_notes: resolvedNotes,
              signature_url: signatureDataUrl ?? pkg.signature_url ?? null,
            }
          : pkg
      );
      setLocalPackages(updatedLocalPkgs);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(CACHED_PACKAGES_KEY, JSON.stringify(updatedLocalPkgs));
      }

      setLoading(false);
      resetForm();
      alert(
        'Offline: Delivery, photos, and signature saved locally. They will upload and sync to Supabase automatically when back online.'
      );
      return;
    }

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

    const { data: deliveryData, error: deliveryError } = await supabase
      .from('deliveries')
      .insert([
        {
          recipient_name: resolvedRecipientName,
          picked_up_by: resolvedPickedUpBy,
          delivered_by: deliveredBy,
          signature_url: signatureDataUrl,
          photo_url: uploadedPhotoUrls[0] ?? null,
          photo_urls: uploadedPhotoUrls,
          notes: resolvedNotes,
        },
      ])
      .select()
      .single();

    if (deliveryError) {
      alert('Error saving delivery: ' + deliveryError.message);
      setLoading(false);
      return;
    }

    const { error: updateError } = await supabase
      .from('packages')
      .update({
        delivery_id: deliveryData.id,
        recipient_email: deliveryEmail,
        recipient_position: resolvedPosition,
        delivered_by: deliveredBy,
        delivered_by_staff_id: selectedStaff.id,
        delivered_by_position: selectedStaff.position,
        picked_up_by: resolvedPickedUpBy,
        delivered_at: deliveredIso,
        delivery_notes: resolvedNotes,
        status: 'Delivered',
      })
      .in('id', selectedPackageIds);

    if (updateError) {
      alert('Error updating packages: ' + updateError.message);
      setLoading(false);
      return;
    }

    let emailSent = false;
    if (deliveryEmail.trim()) {
      const originalRecipientName = selectedList[0]?.recipient_name || resolvedRecipientName;

      if (deliveryRecipient.trim()) {
        await saveToDirectory({
          name: deliveryRecipient.trim(),
          email: deliveryEmail,
          building: selectedList[0]?.building,
          room_number: selectedList[0]?.room_number,
          position: resolvedPosition ?? undefined,
        });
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
    await onSaved();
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
            {isOnline ? 'Online' : 'Offline Mode (Saving Locally)'}
          </span>
        </div>

        {queuedJobs.length > 0 && (
          <button
            type="button"
            disabled={!isOnline || syncing}
            onClick={() => void syncQueuedDeliveries()}
            className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold"
          >
            {syncing
              ? 'Syncing...'
              : `Sync Pending Deliveries (${queuedJobs.length})`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <EmailLookupInput
          directory={localDirectory}
          onSelect={(person) => {
            if (!deliveryRecipient.trim()) setDeliveryRecipient(person.name);
            setDeliveryEmail(person.email);
            if (person.position && !deliveryPosition) setDeliveryPosition(person.position);
          }}
        />

        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Delivered By (Staff) *</label>
          <select required value={staffId} onChange={(e) => setStaffId(e.target.value)} disabled={staffLoading || loading} className="w-full p-3 border-2 border-gray-400 rounded-lg font-semibold bg-white">
            <option value="">{staffLoading ? 'Loading staff...' : 'Select staff member'}</option>
            {staff.map((member) => <option key={member.id} value={member.id}>{member.name} — {member.position}</option>)}
          </select>
          {staffError && <p className="text-sm text-red-700 mt-2">{staffError}</p>}
          <button type="button" onClick={() => void loadStaff()} disabled={!isOnline || staffLoading || loading} className="text-sm text-blue-700 underline mt-2">Refresh staff roster</button>
          <label className="block text-base font-bold text-gray-900 mt-3 mb-1.5">Staff Position (Auto-filled)</label>
          <input readOnly value={selectedStaff?.position || ''} placeholder="Select staff first" className="w-full p-3 border-2 border-gray-300 rounded-lg bg-gray-100 font-semibold" />
        </div>
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Recipient Email (for automated receipt)
        </label>
        <input
          type="email"
          value={deliveryEmail}
          onChange={(e) => setDeliveryEmail(e.target.value)}
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder="e.g. jdoe@hawaii.edu"
        />
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-2">
          Select Pending Packages ({selectedPackageIds.length} selected):
        </label>
        <input
          type="text"
          value={deliverySearch}
          onChange={(e) => setDeliverySearch(e.target.value)}
          placeholder="Search recipient, building, carrier or internal tracking #..."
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
                      if (!deliveryRecipient) setDeliveryRecipient(pkg.recipient_name);
                      if (!deliveryEmail && pkg.recipient_email) setDeliveryEmail(pkg.recipient_email);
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

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Delivery / Damage Photos (Up to {MAX_DELIVERY_PHOTOS} — {deliveryPhotoFiles.length} added)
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

      <div className="space-y-4 border-t-2 border-gray-300 pt-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-base font-bold text-gray-900 mb-1.5">
              Picked Up By
            </label>
            <input
              type="text"
              value={deliveryRecipient}
              onChange={(e) => setDeliveryRecipient(e.target.value)}
              className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
              placeholder="Person signing"
            />
          </div>

          <div>
            <label className="block text-base font-bold text-gray-900 mb-1.5">
              Pickup Person’s Position
            </label>
            <select
              value={deliveryPosition}
              onChange={(e) => setDeliveryPosition(e.target.value)}
              className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select position</option>
              {POSITIONS.map((pos) => (
                <option key={pos} value={pos}>{pos}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">
            Additional Comments
          </label>
          <textarea
            rows={3}
            value={deliveryNotes}
            onChange={(e) => setDeliveryNotes(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
            placeholder="Any extra delivery notes or drop-off details..."
          />
        </div>

        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">
            Recipient Signature (One signature for all selected packages)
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
      </div>

      <button
        type="submit"
        disabled={loading || syncing || staffLoading || !selectedStaff}
        className="w-full bg-green-700 hover:bg-green-800 text-white p-3.5 rounded-xl font-bold text-lg shadow-md transition-all"
      >
        {loading
          ? 'Processing...'
          : isOnline
            ? 'Complete Batch Delivery & Send Receipt'
            : 'Save Delivery Offline (Queue for Sync)'}
      </button>
    </form>
  );
}