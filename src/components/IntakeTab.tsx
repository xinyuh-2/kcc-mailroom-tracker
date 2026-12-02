'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry } from '@/types/mailroom';
import { compressImage } from '@/lib/media';
import EmailLookupInput from './EmailLookupInput';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { saveToDirectory } from '@/lib/directory';

const CARRIERS = ['Amazon', 'USPS', 'UPS', 'FedEx', 'DHL', 'OnTrac/Lasership', 'Internal Campus', 'Other'];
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
const PENDING_INTAKES_KEY = 'mailroom_pending_intakes_v1';
const CACHED_INTAKE_DIR_KEY = 'mailroom_cached_directory_v1';

interface StaffMember { id: string; name: string; position: string; }

interface QueuedIntakeJob {
  id: string;
  createdAt: string;
  nowIso: string;
  trackingNumber: string;
  recipientName: string;
  recipientEmail: string;
  building: string;
  roomNumber: string;
  receivedBy: string;
  receivedByStaffId?: string;
  receivedByPosition?: string;
  carrier: string;
  carrierType: string;
  notes: string;
  photoDataUrls: string[];
  directoryEntry?: {
    name: string;
    email: string;
    building: string;
    room_number: string;
  };
  emailPayload: {
    type: 'intake';
    recipient_email: string;
    recipient_name: string;
    timestamp: string;
    packages: {
      tracking_number: string;
      carrier: string;
      building: string;
      room_number: string;
      notes: string;
      photo_url: string | null;
    }[];
  } | null;
}

interface Props {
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

function readQueuedIntakes(): QueuedIntakeJob[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_INTAKES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueuedIntakes(jobs: QueuedIntakeJob[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PENDING_INTAKES_KEY, JSON.stringify(jobs));
}

export default function IntakeTab({ directory, onSaved }: Props) {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof window !== 'undefined' ? window.navigator.onLine : true
  );
  const [queuedJobs, setQueuedJobs] = useState<QueuedIntakeJob[]>([]);
  const [localDirectory, setLocalDirectory] = useState<DirectoryEntry[]>(directory);

  const [trackingNum, setTrackingNum] = useState('');
  const [recipient, setRecipient] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [building, setBuilding] = useState('Iliahi');
  const [roomNumber, setRoomNumber] = useState('');
  const [staffId, setStaffId] = useState('');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState('');
  const [lastInternalNumber, setLastInternalNumber] = useState('');
  const selectedStaff = staff.find((member) => member.id === staffId);

  async function loadStaff() {
    setStaffLoading(true);
    setStaffError('');
    try {
      const { data, error } = await supabase.from('mailroom_staff')
        .select('id, name, position').eq('active', true).order('name');
      if (error) throw error;
      setStaff(data || []);
      if (!data?.length) setStaffError('No active staff available. Sign in with an authorized account or contact a manager.');
    } catch (error) {
      setStaffError('Unable to load staff: ' + (error as { message?: string })?.message);
    } finally {
      setStaffLoading(false);
    }
  }

  useEffect(() => {
    void loadStaff();
    const refresh = () => { void loadStaff(); };
    window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  }, []);

  const [carrier, setCarrier] = useState('Amazon');
  const [customCarrier, setCustomCarrier] = useState('');
  const [carrierType, setCarrierType] = useState('Ground');
  const [customCarrierType, setCustomCarrierType] = useState('');
  const [notes, setNotes] = useState('');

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
    setQueuedJobs(readQueuedIntakes());

    if (directory.length > 0) {
      setLocalDirectory(directory);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(CACHED_INTAKE_DIR_KEY, JSON.stringify(directory));
      }
    } else if (typeof window !== 'undefined') {
      const cached = window.localStorage.getItem(CACHED_INTAKE_DIR_KEY);
      if (cached) {
        try {
          setLocalDirectory(JSON.parse(cached));
        } catch {
          // ignore malformed cache
        }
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
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current);
      }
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
  if (scanTimeoutRef.current) {
    clearTimeout(scanTimeoutRef.current);
  }

  setIsScanning(true);
  setTorchOn(false);
  setCanTorch(false);
  setZoomed(false);

  let scanCompleted = false;

  scanTimeoutRef.current = setTimeout(async () => {
    try {
      const html5QrCode = new Html5Qrcode('barcode-reader', {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.CODE_93,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.CODABAR,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.DATA_MATRIX,
          Html5QrcodeSupportedFormats.PDF_417,
          Html5QrcodeSupportedFormats.AZTEC,
          Html5QrcodeSupportedFormats.MAXICODE,
        ],
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true,
        },
        verbose: false,
      });

      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 15,
          disableFlip: false,
          videoConstraints: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        },
        (decodedText) => {
          if (scanCompleted) return;

          const trackingNumber = decodedText.trim();

          if (!trackingNumber) return;

          scanCompleted = true;

          if (navigator.vibrate) {
            navigator.vibrate(100);
          }

          setTrackingNum(trackingNumber);
          void stopScanner();
        },
        () => {}
      );

      if (scanCompleted) return;

      await detectTorchSupport(html5QrCode);

      try {
        await html5QrCode.applyVideoConstraints({
          advanced: [
            { focusMode: 'continuous' } as any,
          ],
        });
      } catch {
        // Continuous autofocus is device-dependent.
      }

    } catch (error) {
      console.error('Barcode scanner error:', error);
      await stopScanner();

      alert(
        'Unable to start camera. Check camera permissions and try again.'
      );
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
    const currentQueue = readQueuedIntakes();
    if (currentQueue.length === 0) return;

    setSyncing(true);
    const remaining: QueuedIntakeJob[] = [];

    for (const job of currentQueue) {
      try {
        const uploadedPhotoUrls: string[] = [];

        for (let i = 0; i < job.photoDataUrls.length; i++) {
          const blob = await dataUrlToBlob(job.photoDataUrls[i]);
          const fileName = `${Date.now()}-${i + 1}-${Math.random()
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

        const { error: insertError } = await supabase.from('packages').insert([
          {
            tracking_number: job.trackingNumber,
            recipient_name: job.recipientName,
            recipient_email: job.recipientEmail,
            building: job.building,
            room_number: job.roomNumber,
            received_by: job.receivedBy,
            received_by_staff_id: job.receivedByStaffId ?? null,
            received_by_position: job.receivedByPosition ?? null,
            picked_up_by: null,
            carrier: job.carrier,
            carrier_type: job.carrierType,
            notes: job.notes,
            photo_url: primaryPhotoUrl,
            photo_urls: uploadedPhotoUrls,
            received_at: job.nowIso,
            status: 'Pending',
          },
        ]);

        if (insertError) throw insertError;

        if (job.directoryEntry) {
          try { await saveToDirectory(job.directoryEntry); } catch (err) { console.error("Package saved; directory update failed:", err); }
        }

        if (job.emailPayload) {
          try {
            await fetch('/api/send-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...job.emailPayload,
                packages: job.emailPayload.packages.map((pkg) => ({
                  ...pkg,
                  photo_url: primaryPhotoUrl,
                })),
              }),
            });
          } catch (emailErr) {
            console.error('Failed to send queued intake email:', emailErr);
          }
        }
      } catch (err) {
        console.error('Failed to sync queued intake, keeping in queue:', err);
        remaining.push(job);
      }
    }

    writeQueuedIntakes(remaining);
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
    setCustomCarrier('');
    setCustomCarrierType('');
    setNotes('');
    syncPhotoPreviews([]);
    if (photoInputRef.current) photoInputRef.current.value = '';
  }

  async function handleIntake(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStaff) { alert("Select a receiving staff member first."); return; }
    setLoading(true);
    setLastInternalNumber('');
    try {

    const finalCarrier = carrier === 'Other' ? customCarrier.trim() || 'Other' : carrier;
    const finalCarrierType = carrierType === 'Other' ? customCarrierType.trim() || 'Other' : carrierType;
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
      const job: QueuedIntakeJob = {
        id: `int-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        nowIso,
        trackingNumber: trackingNum,
        recipientName: recipient,
        recipientEmail,
        building,
        roomNumber,
        receivedBy: selectedStaff.name,
        receivedByStaffId: selectedStaff.id,
        receivedByPosition: selectedStaff.position,
        carrier: finalCarrier,
        carrierType: finalCarrierType,
        notes,
        photoDataUrls: compressedPhotos.map((item) => item.dataUrl),
        directoryEntry: recipientEmail.trim()
          ? {
              name: recipient,
              email: recipientEmail,
              building,
              room_number: roomNumber,
            }
          : undefined,
        emailPayload: recipientEmail.trim()
          ? {
              type: 'intake',
              recipient_email: recipientEmail,
              recipient_name: recipient,
              timestamp: nowIso,
              packages: [
                {
                  tracking_number: trackingNum,
                  carrier: `${finalCarrier} (${finalCarrierType})`,
                  building,
                  room_number: roomNumber,
                  notes,
                  photo_url: null,
                },
              ],
            }
          : null,
      };

      const nextQueue = [...readQueuedIntakes(), job];
      writeQueuedIntakes(nextQueue);
      setQueuedJobs(nextQueue);

      setLoading(false);
      resetForm();
      alert(
        'Offline: Package and photos saved locally. They will upload and sync to Supabase automatically when back online.'
      );
      return;
    }

    const uploadedPhotoUrls: string[] = [];
    for (let i = 0; i < compressedPhotos.length; i++) {
      const { blob } = compressedPhotos[i];
      const fileName = `${Date.now()}-${i + 1}-${Math.random().toString(36).substring(2, 7)}.jpg`;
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
        recipient_name: recipient,
        recipient_email: recipientEmail,
        building,
        room_number: roomNumber,
        received_by: selectedStaff.name,
        received_by_staff_id: selectedStaff.id,
        received_by_position: selectedStaff.position,
        picked_up_by: null,
        carrier: finalCarrier,
        carrier_type: finalCarrierType,
        notes,
        photo_url: primaryPhotoUrl,
        photo_urls: uploadedPhotoUrls,
        received_at: nowIso,
        status: 'Pending',
      },
    ]).select('internal_tracking_number').single();

    if (error) {
      alert('Error saving package: ' + error.message);
      setLoading(false);
      return;
    }

    setLastInternalNumber(savedPackage?.internal_tracking_number || '');
    if (recipientEmail.trim()) {
      try {
      await saveToDirectory({
        name: recipient,
        email: recipientEmail,
        building,
        room_number: roomNumber,
      });
      } catch (err) { console.error('Package saved; directory update failed:', err); }
      try {
        const response = await fetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'intake',
            recipient_email: recipientEmail,
            recipient_name: recipient,
            timestamp: nowIso,
            packages: [
              {
                tracking_number: trackingNum,
                carrier: `${finalCarrier} (${finalCarrierType})`,
                building,
                room_number: roomNumber,
                notes,
                photo_url: primaryPhotoUrl,
              },
            ],
          }),
        });
        if (!response.ok) throw new Error('Email request failed');
      } catch (err) {
        alert('Package saved, but email failed. Do not resubmit.');
        console.error('Failed to send intake email:', err);
      }
    }

    setLoading(false);
    resetForm();
    try { await onSaved(); } catch (err) { console.error('Package saved; refresh failed:', err); }
    alert('Package logged successfully! Internal tracking: ' + (savedPackage?.internal_tracking_number || 'Not returned'));
    } catch (err) {
      alert('Intake could not complete: ' + ((err as { message?: string })?.message || String(err)));
    } finally { setLoading(false); }
  }

  return (
    <form onSubmit={handleIntake} className="space-y-5 bg-white p-7 rounded-xl shadow-lg border border-gray-200">
      <div className="flex flex-wrap justify-between items-center gap-3 border-b pb-3">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-extrabold text-gray-900">Incoming Package Intake</h2>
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
              {syncing ? 'Syncing...' : `Sync Pending Intakes (${queuedJobs.length})`}
            </button>
          )}
          <span className="text-sm font-semibold text-gray-600 bg-gray-100 px-2.5 py-1 rounded">
            Auto-timestamped
          </span>
        </div>
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          Carrier Tracking Number / Barcode *
        </label>
        <div className="flex gap-2.5">
          <input
            type="text"
            value={trackingNum}
            onChange={(e) => setTrackingNum(e.target.value)}
            required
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
              #barcode-reader video {
                object-fit: cover !important;
                width: 100% !important;
              }
              #qr-shaded-region {
                border-color: rgba(0, 0, 0, 0.65) !important;
              }
            `}</style>

            <div id="barcode-reader" className="w-full" />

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
                Keep the entire barcode visible and move slowly until focused.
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

      <div className="bg-gray-50 border rounded-lg p-3">
        <p className="font-bold text-gray-900">Internal Tracking Number</p>
        <p className="text-sm text-gray-600">Generated automatically when saved to Supabase.</p>
        {lastInternalNumber && <p className="font-bold text-blue-700 mt-1">Last saved: {lastInternalNumber}</p>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Recipient Name</label>
          <input
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            required
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder="e.g. John Doe"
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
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

        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Carrier Type / Service *</label>
          <select
            value={carrierType}
            onChange={(e) => setCarrierType(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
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
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Campus Building *</label>
          <select
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Received By (Staff) *</label>
          <select required value={staffId} onChange={(e) => setStaffId(e.target.value)} disabled={staffLoading || loading} className="w-full p-3 border-2 border-gray-400 rounded-lg font-semibold bg-white">
            <option value="">{staffLoading ? 'Loading staff...' : 'Select staff member'}</option>
            {staff.map((member) => <option key={member.id} value={member.id}>{member.name} — {member.position}</option>)}
          </select>
          {staffError && <p className="text-sm text-red-700 mt-2">{staffError}</p>}
          <button type="button" onClick={() => void loadStaff()} disabled={!isOnline || staffLoading || loading} className="text-sm text-blue-700 underline mt-2">Refresh staff roster</button>
        </div>
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">Staff Position (Auto-filled)</label>
          <input readOnly value={selectedStaff?.position || ''} placeholder="Select staff first" className="w-full p-3 border-2 border-gray-300 rounded-lg bg-gray-100 font-semibold" />
        </div>
      </div>

      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">Additional Comments / Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder="e.g. Fragile, oversized box, perishable..."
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
        disabled={loading || staffLoading || !selectedStaff}
        className="w-full bg-blue-700 hover:bg-blue-800 text-white p-3.5 rounded-xl font-bold text-lg shadow-md transition-all"
      >
        {loading
          ? 'Saving Package...'
          : isOnline
            ? 'Log Package'
            : 'Save Package Offline (Queue for Sync)'}
      </button>
    </form>
  );
}