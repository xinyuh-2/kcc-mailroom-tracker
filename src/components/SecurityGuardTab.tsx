'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry } from '@/types/mailroom';
import { compressImage } from '@/lib/media';
import EmailLookupInput from './EmailLookupInput';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { saveToDirectory } from '@/lib/directory';

const CARRIERS = ['Unknown', 'Amazon', 'USPS', 'UPS', 'FedEx', 'DHL', 'OnTrac/Lasership', 'Internal Campus', 'Other'];
const CARRIERS_TYPES = [
  'Ground',
  'First class',
  'Priority Mail',
  'Express',
  'Media Mail',
  'Next Day Air',
  'SurePost',
  'Home Delivery',
  'Freight',
  'International and domestic priority shipping',
  'Direct deliveries via Amazon drivers',
  'Ground Advantage',
  'Regional commerce carriers',
  'Internal Campus',
  'Other',
];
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
const CACHED_SECURITY_DIR_KEY = 'mailroom_cached_security_directory_v1';
const CACHED_SECURITY_GUARDS_KEY = 'mailroom_cached_security_guards_v1';
const UNATTENDED_STATUS = 'Unattended';

interface SecurityGuard {
  id: string;
  name: string;
}

interface QueuedSecurityIntakeJob {
  id: string;
  createdAt: string;
  nowIso: string;
  trackingNumber: string;
  recipientName: string;
  recipientEmail: string;
  foundBuilding?: string;
  foundLocation?: string;
  storedLocation?: string;
  building: string;
  roomNumber: string;
  receivedBy: string;
  carrier: string;
  carrierType: string;
  notes: string;
  status: string;
  isUnattended: boolean;
  photoDataUrls: string[];
  directoryEntry?: {
    name: string;
    email: string;
    building: string;
    room_number: string;
  };
  emailPayload: {
    type: 'unattended_intake';
    is_unattended: boolean;
    recipient_email: string;
    recipient_name: string;
    timestamp: string;
    packages: {
      tracking_number: string;
      carrier: string;
      building: string;
      room_number: string;
      notes: string;
      status: string;
      photo_url: string | null;
    }[];
  } | null;
}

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

function readQueuedSecurityIntakes(): QueuedSecurityIntakeJob[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_SECURITY_INTAKES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueuedSecurityIntakes(jobs: QueuedSecurityIntakeJob[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PENDING_SECURITY_INTAKES_KEY, JSON.stringify(jobs));
}

async function notifyMailroom(payload: Record<string, unknown>) {
  const response = await fetch('/api/send-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, type: 'unattended_intake', is_unattended: true }),
  });
  if (!response.ok) throw new Error(`Notification failed (${response.status}): ${await response.text()}`);
}

export default function SecurityGuardTab({ directory, onSaved }: Props) {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof window !== 'undefined' ? window.navigator.onLine : true
  );
  const [queuedJobs, setQueuedJobs] = useState<QueuedSecurityIntakeJob[]>([]);
  const [localDirectory, setLocalDirectory] = useState<DirectoryEntry[]>(directory);

  const [guards, setGuards] = useState<SecurityGuard[]>([]);
  const [selectedGuard, setSelectedGuard] = useState('');
  const [customGuardName, setCustomGuardName] = useState('');

  const [trackingNum, setTrackingNum] = useState('');
  const [recipient, setRecipient] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [building, setBuilding] = useState('');
  const [roomNumber, setRoomNumber] = useState('');

  const [carrier, setCarrier] = useState('Unknown');
  const [customCarrier, setCustomCarrier] = useState('');
  const [carrierType, setCarrierType] = useState('Unknown');
  const [customCarrierType, setCustomCarrierType] = useState('');
  const [notes, setNotes] = useState('');
  const [foundBuilding, setFoundBuilding] = useState('');
  const [otherBuilding, setOtherBuilding] = useState('');
  const [foundLocation, setFoundLocation] = useState('');
  const [storedLocation, setStoredLocation] = useState('');

  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const previewsRef = useRef<string[]>([]);

  const [isScanning, setIsScanning] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [canTorch, setCanTorch] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    async function loadGuards() {
      // Load cached guards immediately for instant/offline rendering
      if (typeof window !== 'undefined') {
        const cached = window.localStorage.getItem(CACHED_SECURITY_GUARDS_KEY);
        if (cached) {
          try {
            const parsed = JSON.parse(cached) as SecurityGuard[];
            if (Array.isArray(parsed) && parsed.length > 0) {
              setGuards(parsed);
              setSelectedGuard((prev) => prev || '');
            }
          } catch {}
        }
      }

      // Fetch latest active guard roster from Supabase
      const { data, error } = await supabase
        .from('security_guards')
        .select('id, name')
        .eq('active', true)
        .order('name', { ascending: true });

      if (!error && data) {
        setGuards(data);
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(CACHED_SECURITY_GUARDS_KEY, JSON.stringify(data));
        }
        setSelectedGuard((prev) => {
          if (prev && (prev === 'Other' || data.some((g) => g.name === prev))) return prev;
          return '';
        });
      } else if (guards.length === 0) {
        setSelectedGuard((prev) => prev || 'Other');
      }
    }

    void loadGuards();
  }, []);

  useEffect(() => {
    setQueuedJobs(readQueuedSecurityIntakes());

    if (directory.length > 0) {
      setLocalDirectory(directory);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(CACHED_SECURITY_DIR_KEY, JSON.stringify(directory));
      }
    } else if (typeof window !== 'undefined') {
      const cached = window.localStorage.getItem(CACHED_SECURITY_DIR_KEY);
      if (cached) {
        try {
          setLocalDirectory(JSON.parse(cached));
        } catch {}
      }
    }
  }, [directory]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    function handleOnline() {
      setIsOnline(true);
      void syncQueuedIntakes();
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
    previewsRef.current = photoPreviews;
  }, [photoPreviews]);

  useEffect(() => {
    return () => {
      if (scanTimeoutRef.current) clearTimeout(scanTimeoutRef.current);
      previewsRef.current.forEach((url) => URL.revokeObjectURL(url));
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current.clear();
      }
    };
  }, []);

  async function detectTorchSupport(html5QrCode: Html5Qrcode) {
    try {
      const capabilities = html5QrCode.getRunningTrackCapabilities() as MediaTrackCapabilities & {
        torch?: boolean;
      };
      setCanTorch(Boolean(capabilities?.torch));
    } catch {
      setCanTorch(false);
    }
  }

  async function startScanner() {
    if (scanTimeoutRef.current) clearTimeout(scanTimeoutRef.current);
    setIsScanning(true);
    setTorchOn(false);
    setCanTorch(false);
    setZoomed(false);

    scanTimeoutRef.current = setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode('security-barcode-reader', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
            Html5QrcodeSupportedFormats.PDF_417,
          ],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (viewfinderWidth, viewfinderHeight) => ({
              width: Math.floor(viewfinderWidth * 0.88),
              height: Math.floor(viewfinderHeight * 0.4),
            }),
            videoConstraints: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          },
          (decodedText) => {
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(100);
            }
            setTrackingNum(decodedText);
            void stopScanner();
          },
          () => {}
        );

        await detectTorchSupport(html5QrCode);

        try {
          await html5QrCode.applyVideoConstraints({
            advanced: [{ focusMode: 'continuous' } as any],
          });
        } catch {}
      } catch {
        alert('Camera permission denied or unavailable. Make sure you are using HTTPS.');
        setIsScanning(false);
      }
    }, 100);
  }

  async function toggleTorch() {
    if (!scannerRef.current) return;
    const next = !torchOn;
    try {
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: next } as any],
      });
      setTorchOn(next);
    } catch {
      setCanTorch(false);
    }
  }

  async function toggleZoom() {
    if (!scannerRef.current) return;
    const next = !zoomed;
    try {
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ zoom: next ? 2.0 : 1.0 } as any],
      });
      setZoomed(next);
    } catch {
      alert('Camera zoom is not supported on this device.');
    }
  }

  async function stopScanner() {
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {}
      scannerRef.current = null;
    }
    setTorchOn(false);
    setCanTorch(false);
    setZoomed(false);
    setIsScanning(false);
  }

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

  async function syncQueuedIntakes() {
    if (typeof window !== 'undefined' && !window.navigator.onLine) return;
    const currentQueue = readQueuedSecurityIntakes();
    if (currentQueue.length === 0) return;

    setSyncing(true);
    const remaining: QueuedSecurityIntakeJob[] = [];

    for (const job of currentQueue) {
      try {
        const uploadedPhotoUrls: string[] = [];

        for (let i = 0; i < job.photoDataUrls.length; i++) {
          const blob = await dataUrlToBlob(job.photoDataUrls[i]);
          const fileName = `security-${Date.now()}-${i + 1}-${Math.random()
            .toString(36)
            .substring(2, 7)}.jpg`;
          const { error: uploadError } = await supabase.storage
            .from('package-photos')
            .upload(fileName, blob, { contentType: blob.type || 'image/jpeg' });

          if (uploadError) throw uploadError;

          const { data: publicUrlData } = supabase.storage
            .from('package-photos')
            .getPublicUrl(fileName);
          uploadedPhotoUrls.push(publicUrlData.publicUrl);
        }

        const primaryPhotoUrl = uploadedPhotoUrls[0] ?? null;

        const { data: savedPackage, error: insertError } = await supabase.from('packages').insert([
          {
            tracking_number: job.trackingNumber,
            found_building: job.foundBuilding || null,
            found_location: job.foundLocation || null,
            stored_location: job.storedLocation || null,
            review_status: 'Awaiting Review',
            recipient_name: job.recipientName,
            recipient_email: job.recipientEmail,
            building: job.building,
            room_number: job.roomNumber,
            received_by: job.receivedBy,
            picked_up_by: null,
            carrier: job.carrier,
            carrier_type: job.carrierType,
            notes: job.notes,
            photo_url: primaryPhotoUrl,
            photo_urls: uploadedPhotoUrls,
            received_at: job.nowIso,
            status: job.status || UNATTENDED_STATUS,
            is_unattended: true,
          },
        ]).select('internal_tracking_number').single();

        if (insertError) throw insertError;

        try {
          await notifyMailroom({
            recipient_name: job.recipientName,
            timestamp: job.nowIso,
            packages: [{
              internal_tracking_number: savedPackage?.internal_tracking_number,
              tracking_number: job.trackingNumber,
              carrier: job.carrier,
              building: job.building,
              room_number: job.roomNumber,
              found_building: job.foundBuilding,
              found_location: job.foundLocation,
              stored_location: job.storedLocation,
              received_by: job.receivedBy,
              review_status: 'Awaiting Review',
              notes: job.notes,
              photo_url: primaryPhotoUrl,
            }],
          });
        } catch (err) {
          console.error(err);
          alert('Offline report saved, but email notification failed. Notify the mailroom manually.');
        }
        if (job.directoryEntry) {
          try { await saveToDirectory(job.directoryEntry); }
          catch (err) { console.error('Directory update failed:', err); }
        }
      } catch (err) {
        console.error('Failed to sync queued security intake, keeping in queue:', err);
        remaining.push(job);
      }
    }

    writeQueuedSecurityIntakes(remaining);
    setQueuedJobs(remaining);
    setSyncing(false);

    if (remaining.length < currentQueue.length) {
      await onSaved();
    }
  }

  function resetForm() {
    setTrackingNum('');
    setRecipient('');
    setRecipientEmail('');
    setRoomNumber('');
    setCustomGuardName('');
    setCustomCarrier('');
    setCustomCarrierType('');
    setNotes('');
    setBuilding('');
    setFoundBuilding('');
    setOtherBuilding('');
    setFoundLocation('');
    setStoredLocation('');
    setCarrier('Unknown');
    setCarrierType('Unknown');
    syncPhotoPreviews([]);
    if (photoInputRef.current) photoInputRef.current.value = '';
  }

  async function handleSecurityIntake(e: React.FormEvent) {
    e.preventDefault();
    const finalFoundBuilding = foundBuilding === 'Other' ? otherBuilding.trim() : foundBuilding;
    if (!finalFoundBuilding || !foundLocation.trim()) {
      alert('Please enter the building and exact location found.');
      return;
    }
    setLoading(true);
    try {

    const finalCarrier = carrier === 'Other' ? customCarrier.trim() || 'Other' : carrier;
    const finalCarrierType =
      carrierType === 'Other' ? customCarrierType.trim() || 'Other' : carrierType;
    const finalRecipient = recipient.trim() || 'Unattended Recipient';
    const finalReceivedBy =
      selectedGuard === 'Other'
        ? customGuardName.trim() || 'Security Guard'
        : selectedGuard || 'Security Guard';
    const finalNotes = formatUnattendedNotes(notes);
    const nowIso = new Date().toISOString();

    const compressedPhotos: { blob: Blob; dataUrl: string }[] = [];
    for (const file of photoFiles) {
      const compressedBlob = await compressImage(file);
      const dataUrl = await blobToDataUrl(compressedBlob);
      compressedPhotos.push({ blob: compressedBlob, dataUrl });
    }

    const offlineNow =
      (typeof window !== 'undefined' && !window.navigator.onLine) || !isOnline;

    if (offlineNow) {
      const job: QueuedSecurityIntakeJob = {
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        nowIso,
        trackingNumber: trackingNum,
        foundBuilding: finalFoundBuilding,
        foundLocation: foundLocation.trim(),
        storedLocation: storedLocation.trim(),
        recipientName: finalRecipient,
        recipientEmail,
        building,
        roomNumber,
        receivedBy: finalReceivedBy,
        carrier: finalCarrier,
        carrierType: finalCarrierType,
        notes: finalNotes,
        status: UNATTENDED_STATUS,
        isUnattended: true,
        photoDataUrls: compressedPhotos.map((item) => item.dataUrl),
        directoryEntry: recipientEmail.trim()
          ? {
              name: finalRecipient,
              email: recipientEmail,
              building,
              room_number: roomNumber,
            }
          : undefined,
        emailPayload: recipientEmail.trim()
          ? {
              type: 'unattended_intake',
              is_unattended: true,
              recipient_email: recipientEmail,
              recipient_name: finalRecipient,
              timestamp: nowIso,
              packages: [
                {
                  tracking_number: trackingNum,
                  carrier: `${finalCarrier} (${finalCarrierType})`,
                  building,
                  room_number: roomNumber,
                  notes: finalNotes,
                  status: UNATTENDED_STATUS,
                  photo_url: null,
                },
              ],
            }
          : null,
      };

      const nextQueue = [...readQueuedSecurityIntakes(), job];
      writeQueuedSecurityIntakes(nextQueue);
      setQueuedJobs(nextQueue);

      setLoading(false);
      resetForm();
      alert(
        'Offline: Unattended package and photos saved locally. They will upload and sync to Supabase automatically when back online.'
      );
      return;
    }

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

    const { data: savedPackage, error } = await supabase.from('packages').insert([
      {
        tracking_number: trackingNum,
        found_building: finalFoundBuilding,
        found_location: foundLocation.trim(),
        stored_location: storedLocation.trim() || null,
        review_status: 'Awaiting Review',
        recipient_name: finalRecipient,
        recipient_email: recipientEmail,
        building,
        room_number: roomNumber,
        received_by: finalReceivedBy,
        picked_up_by: null,
        carrier: finalCarrier,
        carrier_type: finalCarrierType,
        notes: finalNotes,
        photo_url: primaryPhotoUrl,
        photo_urls: uploadedPhotoUrls,
        received_at: nowIso,
        status: UNATTENDED_STATUS,
        is_unattended: true,
      },
    ]).select('internal_tracking_number').single();

    if (error) {
      alert('Error saving unattended package: ' + error.message);
      setLoading(false);
      return;
    }

    let emailSent = false;
    try {
      await notifyMailroom({
        recipient_name: finalRecipient,
        timestamp: nowIso,
        packages: [{
          internal_tracking_number: savedPackage?.internal_tracking_number,
          tracking_number: trackingNum,
          carrier: finalCarrier,
          building,
          room_number: roomNumber,
          found_building: finalFoundBuilding,
          found_location: foundLocation.trim(),
          stored_location: storedLocation.trim(),
          received_by: finalReceivedBy,
          review_status: 'Awaiting Review',
          notes: finalNotes,
          photo_url: primaryPhotoUrl,
        }],
      });
      emailSent = true;
    } catch (err) { console.error('Mailroom notification failed:', err); }
    if (recipientEmail.trim()) {
      try { await saveToDirectory({ name: finalRecipient, email: recipientEmail, building, room_number: roomNumber }); }
      catch (err) { console.error('Directory update failed:', err); }
    }
    resetForm();
    alert(`Report saved: ${savedPackage?.internal_tracking_number || 'Tracking number unavailable'}. ${emailSent ? 'Mailroom notification accepted.' : 'Email failed. Notify the mailroom manually; do not resubmit.'}`);
    await onSaved();
    } catch (err) {
      console.error(err);
      alert('Unable to complete submission. Check the records before retrying.');
    } finally {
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
            {isOnline ? 'Online' : 'Offline Mode (Saving Locally)'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {queuedJobs.length > 0 && (
            <button
              type="button"
              disabled={!isOnline || syncing}
              onClick={() => void syncQueuedIntakes()}
              className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold"
            >
              {syncing ? 'Syncing...' : `Sync Pending Unattended (${queuedJobs.length})`}
            </button>
          )}
          <span className="text-sm font-semibold text-gray-600 bg-gray-100 px-2.5 py-1 rounded">
            Auto-timestamped
          </span>
        </div>
      </div>

      {/* Security Guard Name Dropdown */}
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Security Guard Name *
        </label>
        <select
          value={selectedGuard}
          onChange={(e) => setSelectedGuard(e.target.value)}
          required
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
        >
          <option value="" disabled>Select your name</option>
          {guards.map((g) => (
            <option key={g.id} value={g.name}>
              {g.name}
            </option>
          ))}
          <option value="Other">Other (Enter Name)</option>
        </select>

        {selectedGuard === 'Other' && (
          <input
            type="text"
            value={customGuardName}
            onChange={(e) => setCustomGuardName(e.target.value)}
            required
            placeholder="Enter security guard name..."
            className="mt-2.5 w-full p-3 text-base border-2 border-blue-400 rounded-lg font-semibold bg-blue-50/50 focus:outline-none"
          />
        )}
      </div>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="text-lg font-bold">1. Where did you find it?</h3>
        <label className="block font-bold">Building Found *</label>
        <select required value={foundBuilding} onChange={e => setFoundBuilding(e.target.value)} className="w-full rounded-lg border p-3">
          <option value="">Select building</option>
          {CAMPUS_BUILDINGS.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        {foundBuilding === 'Other' && <input required value={otherBuilding} onChange={e => setOtherBuilding(e.target.value)} placeholder="Specify building or outdoor area" className="w-full rounded-lg border p-3" />}
        <label className="block font-bold">Exact Location Found *</label>
        <input required value={foundLocation} onChange={e => setFoundLocation(e.target.value)} placeholder="e.g. Outside Room 205" className="w-full rounded-lg border p-3" />
        <label className="block font-bold">Where is the package now? (Optional)</label>
        <input value={storedLocation} onChange={e => setStoredLocation(e.target.value)} placeholder="e.g. Security office" className="w-full rounded-lg border p-3" />
      </section>
      <h3 className="text-lg font-bold">2. Package information</h3>
      <p className="rounded-lg bg-blue-50 p-3 text-sm">Internal tracking number is assigned automatically when saved to Supabase.</p>
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Carrier Company *</label>
          <select
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
            {CARRIERS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          {carrier === 'Other' && (
            <input
              type="text"
              value={customCarrier}
              onChange={(e) => setCustomCarrier(e.target.value)}
              required
              placeholder="Enter custom carrier..."
              className="mt-2.5 w-full p-3 text-base border-2 border-blue-400 rounded-lg font-semibold bg-blue-50/50 focus:outline-none"
            />
          )}
        </div>

      <details className="space-y-4 rounded-xl border p-4" open={isScanning || undefined}>
        <summary className="cursor-pointer font-bold">Additional details (optional)</summary>
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Original Tracking Number / Barcode (Optional)
        </label>
        <div className="flex gap-2.5">
          <input
            type="text"
            value={trackingNum}
            onChange={(e) => setTrackingNum(e.target.value)}
            className="flex-1 p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder="Scan or type tracking #"
          />
          <button
            type="button"
            onClick={isScanning ? stopScanner : startScanner}
            className={`px-5 py-3 rounded-lg font-bold text-base text-white shadow ${
              isScanning ? 'bg-red-700 hover:bg-red-800' : 'bg-gray-900 hover:bg-black'
            }`}
          >
            {isScanning ? 'Stop' : 'Scan Barcode'}
          </button>
        </div>

        {isScanning && (
          <div className="mt-3 relative rounded-xl overflow-hidden border-2 border-gray-900 bg-black shadow-xl">
            <style>{`
              @keyframes laserScan {
                0%, 100% { transform: translateY(-42px); opacity: 0.85; }
                50% { transform: translateY(42px); opacity: 1; }
              }
              #security-barcode-reader video {
                object-fit: cover !important;
                width: 100% !important;
              }
              #qr-shaded-region {
                border-color: rgba(0, 0, 0, 0.65) !important;
              }
            `}</style>

            <div id="security-barcode-reader" className="w-full" />

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className="w-[84%] h-[3px] rounded-full bg-emerald-400"
                style={{
                  boxShadow: '0 0 14px 3px rgba(52, 211, 153, 0.95), 0 0 4px 1px #ffffff',
                  animation: 'laserScan 1.8s ease-in-out infinite',
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 bg-gray-900 px-3 py-2 text-white">
              <span className="text-xs font-semibold text-gray-300">
                Hold ~6–10 in back &amp; align with laser
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={toggleZoom}
                  className={`px-3 py-1 rounded text-xs font-bold transition ${
                    zoomed ? 'bg-blue-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-gray-100'
                  }`}
                >
                  {zoomed ? '2x Zoom ON' : '1x Zoom'}
                </button>
                {canTorch && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`px-3 py-1 rounded text-xs font-bold transition ${
                      torchOn ? 'bg-amber-500 text-black' : 'bg-gray-700 hover:bg-gray-600 text-gray-100'
                    }`}
                  >
                    {torchOn ? 'Flash ON' : 'Flash'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">
            Recipient Name (if visible)
          </label>
          <input
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder="Defaults to Unattended Recipient if blank"
          />
        </div>

        <EmailLookupInput
          directory={localDirectory}
          onSelect={(person) => {
            if (!recipient.trim()) setRecipient(person.name);
            setRecipientEmail(person.email);
            if (person.building) setBuilding(person.building);
            if (person.room_number && !roomNumber.trim()) setRoomNumber(person.room_number);
          }}
        />
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">Recipient Email</label>
        <input
          type="email"
          value={recipientEmail}
          onChange={(e) => setRecipientEmail(e.target.value)}
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder="e.g. jdoe@hawaii.edu (auto-saves for future lookups)"
        />
      </div>

        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Carrier Type / Service (Optional)</label>
          <select
            value={carrierType}
            onChange={(e) => setCarrierType(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
            <option value="Unknown">Unknown</option>
            {CARRIERS_TYPES.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
          {carrierType === 'Other' && (
            <input
              type="text"
              value={customCarrierType}
              onChange={(e) => setCustomCarrierType(e.target.value)}
              required
              placeholder="Enter custom type..."
              className="mt-2.5 w-full p-3 text-base border-2 border-blue-400 rounded-lg font-semibold bg-blue-50/50 focus:outline-none"
            />
          )}
        </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Recipient Building (if known)</label>
          <select
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
            <option value="">Unknown</option>
            {CAMPUS_BUILDINGS.map((bldg) => (
              <option key={bldg} value={bldg}>{bldg}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Room Number</label>
          <input
            type="text"
            value={roomNumber}
            onChange={(e) => setRoomNumber(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder="e.g. 102 or 204B"
          />
        </div>
      </div>

      </details>
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Additional Notes (Optional)
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder="Any additional information?"
        />
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Package Photos (Optional, up to {MAX_INTAKE_PHOTOS} — {photoFiles.length} added)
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

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-blue-700 hover:bg-blue-800 text-white p-3.5 rounded-xl font-bold text-lg shadow-md transition-all"
      >
        {loading
          ? 'Saving Unattended Package...'
          : isOnline
            ? 'Submit Unattended Mail Report'
            : 'Save Unattended Package Offline (Queue for Sync)'}
      </button>
    </form>
  );
}