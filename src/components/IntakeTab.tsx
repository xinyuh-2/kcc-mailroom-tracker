'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry } from '@/types/mailroom';
import { compressImage } from '@/lib/media';
import EmailLookupInput from './EmailLookupInput';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { saveToDirectory } from '@/lib/directory';
import { useFormConfiguration } from '@/hooks/useFormConfiguration';
import { useDynamicForm } from '@/hooks/useDynamicForm';
import type { FormConfiguration } from '@/types/formConfig';
import ConfiguredLayout from './forms/ConfiguredLayout';
import DynamicField, { type DynamicFieldProps } from './forms/DynamicField';
import DynamicRosterField from './forms/DynamicRosterField';
import DynamicMediaField from './forms/DynamicMediaField';

const CARRIERS = ['Amazon', 'USPS', 'UPS', 'FedEx', 'DHL', 'OnTrac/Lasership', 'Internal Campus', 'Other'];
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

interface SecurityReport {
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

export default function IntakeTab(props: Props) {
  const { configuration, loading, error } = useFormConfiguration('intake');
  if (!configuration?.enabled) return <p role="alert" className="p-4 text-gray-700">{loading ? 'Loading intake configuration…' : error || 'The published intake configuration is unavailable. Contact a manager.'}</p>;
  return <ConfiguredIntake key={`${configuration.form_key}:${configuration.version}`} {...props} configuration={configuration} />;
}

function ConfiguredIntake({ directory, onSaved, configuration }: Props & { configuration: FormConfiguration }) {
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
    return configured
      ? configured.options.filter((item) => item.active)
          .sort((a, b) => a.display_order - b.display_order)
      : fallback.map((value) => ({ label: value, value }));
  };
  const companyOptions = options('carrier', CARRIERS);
  const buildingOptions = options('building', CAMPUS_BUILDINGS);

  const [reports, setReports] = useState<SecurityReport[]>([]);
  const [selectedReport, setSelectedReport] = useState<SecurityReport | null>(null);
  const [reportSearch, setReportSearch] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportsLoading, setReportsLoading] = useState(false);

  async function loadReports() {
    setReportsLoading(true);
    setReportError('');
    try {
      const { data, error } = await supabase.from('packages')
        .select('id,internal_tracking_number,security_guard_name,received_by,found_building,found_location,stored_location,notes,photo_url,photo_urls')
        .eq('status', 'Unattended').eq('is_unattended', true)
        .is('intake_completed_at', null).order('received_at', { ascending: false });
      if (error) throw error;
      setReports((data || []) as SecurityReport[]);
    } catch (err) {
      setReportError((err as { message?: string }).message || 'Unable to load reports.');
    } finally { setReportsLoading(false); }
  }
  useEffect(() => {
    void loadReports();
    const refresh = () => { void loadReports(); };
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); };
  }, []);

  const [loading, setLoading] = useState(false);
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
  const [staffIds, setStaffIds] = useState<string[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState('');
  const [lastInternalNumber, setLastInternalNumber] = useState('');
  const validStaffSelection = staffIds.length > 0 && staffIds.every(id => staff.some(member => member.id === id));

  async function loadStaff() {
    setStaffLoading(true);
    setStaffError('');
    try {
      const { data, error } = await supabase.from('mailroom_staff')
        .select('id, name, position').eq('active', true).order('name');
      if (error) throw error;
      setStaff(data || []);
      setStaffIds(previous => previous.filter(id => (data || []).some(member => member.id === id)));
      if (!data?.length) setStaffError('No active staff available. Contact a manager.');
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

  function resetForm() {
    dynamic.reset();
    setMediaReset(n => n + 1);
    setSelectedReport(null);
    setStaffIds([]);
    setTrackingNum('');
    setRecipient('');
    setRecipientEmail('');
    setRoomNumber('');
    setCustomCarrier('');
    setNotes('');
    syncPhotoPreviews([]);
    if (photoInputRef.current) photoInputRef.current.value = '';
  }

  async function handleIntake(e: React.FormEvent) {
    e.preventDefault();
    if (submitLock.current || busyFields.current.size) return;
    if (!navigator.onLine || !isOnline) { alert('Reconnect before saving intake. Your current entries remain on this screen.'); return; }
    const payload = dynamic.prepareSubmission();
    if (!payload) return;
    if (!validStaffSelection) { alert("Select at least one active receiving staff member."); return; }
    if (!companyOptions.some((item) => item.value === carrier) ||
        !buildingOptions.some((item) => item.value === building)) {
      alert('Please select an available company and building.');
      return;
    }
    if (selectedReport && (!navigator.onLine || !isOnline)) {
      alert('Connect to the internet to complete an existing security report.');
      return;
    }
    submitLock.current = true;
    setLoading(true);
    setLastInternalNumber('');
    try {

    const finalCarrier = carrier === 'Other' ? customCarrier.trim() || 'Other' : carrier;
    const nowIso = new Date().toISOString();

    const compressedPhotos: { blob: Blob }[] = [];
    for (const file of photoFiles) {
      const compressedBlob = await compressImage(file);
      compressedPhotos.push({ blob: compressedBlob });
    }

    if (!navigator.onLine) throw new Error('Connection lost. Reconnect before saving.');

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

    const existingPhotos = selectedReport ? [selectedReport.photo_url, ...(selectedReport.photo_urls || [])].filter((url): url is string => Boolean(url)) : [];
    const allPhotos = [...new Set([...existingPhotos, ...uploadedPhotoUrls])];
    const primaryPhotoUrl = allPhotos[0] ?? null;
    const { data: packageId, error } = await supabase.rpc('submit_package_intake_v2', {
      p_tracking_number: trackingNum,
      p_recipient_name: recipient,
      p_recipient_email: recipientEmail,
      p_carrier: finalCarrier,
      p_building: building,
      p_room_number: roomNumber,
      p_staff_ids: staffIds,
      p_notes: notes,
      p_photo_urls: uploadedPhotoUrls,
      p_existing_package_id: selectedReport?.id ?? null,
      ...payload,
    });
    if (error) throw error;
    let internalNumber = selectedReport?.internal_tracking_number || '';
    try {
      const result = await supabase.from('packages').select('internal_tracking_number').eq('id', packageId).single();
      if (!result.error) internalNumber = result.data?.internal_tracking_number || internalNumber;
    } catch (err) { console.error('Package saved; tracking lookup failed:', err); }
    setLastInternalNumber(internalNumber);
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
                carrier: finalCarrier,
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
    void loadReports();
    try { await onSaved(); } catch (err) { console.error('Package saved; refresh failed:', err); }
    alert('Package logged successfully! Internal tracking: ' + (internalNumber || 'Not returned — check records'));
    } catch (err) {
      alert('Intake could not complete: ' + ((err as { message?: string })?.message || String(err)));
    } finally { submitLock.current = false; setLoading(false); }
  }

  const requiredKeys = ['tracking_number', 'recipient_name', 'carrier', 'building', 'received_by'];
  const visibleKeys = new Set(configuration.sections.filter(section => section.visible).flatMap(section => section.fields.filter(f => f.visible && f.is_system).map(f => f.field_key)));
  if (requiredKeys.some(key => !visibleKeys.has(key))) {
    return <p role="alert" className="p-4 text-red-700">Intake configuration is missing an essential field. Ask a manager to restore it before logging packages.</p>;
  }
  return (
    <form onSubmit={handleIntake} className="w-full min-w-0 space-y-4 sm:space-y-5 bg-white p-3 sm:p-7 rounded-xl shadow-lg border border-gray-200">
      <div className="flex flex-wrap justify-between items-center gap-3 border-b pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-extrabold text-gray-900">Incoming Package Intake</h2>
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

        <div className="flex items-center gap-2">
          {queuedJobs.length > 0 && <p role="status" className="text-sm text-amber-800">{queuedJobs.length} legacy queued intake(s) preserved locally. Migration required before syncing.</p>}
          <span className="text-sm font-semibold text-gray-600 bg-gray-100 px-2.5 py-1 rounded">
            Auto-timestamped
          </span>
        </div>
      </div>

      <fieldset disabled={loading} className="min-w-0 space-y-5">
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold">Unattended Packages Awaiting Intake ({reports.length})</h3>
          <button type="button" disabled={loading || reportsLoading || !isOnline} onClick={() => void loadReports()} className="text-blue-700 underline">Refresh</button>
        </div>
        {reportError && <p className="text-red-700 text-sm">{reportError}</p>}
        {!isOnline && <p className="text-sm">Security reports require an internet connection to complete.</p>}
        <input value={reportSearch} onChange={e => setReportSearch(e.target.value)} placeholder="Search internal tracking number or location" className="w-full rounded-lg border p-2" />
        <div className="max-h-56 overflow-y-auto space-y-2">
          {reports.filter(report => [report.internal_tracking_number, report.found_building, report.found_location].join(' ').toLowerCase().includes(reportSearch.toLowerCase())).map(report => (
            <button key={report.id} type="button" disabled={loading || mediaBusy || !isOnline || isScanning} onClick={() => {
              if (!window.confirm('Select this report? Current unsaved intake details will be cleared.')) return;
              resetForm(); setSelectedReport(report); setCarrier(''); setBuilding('');
            }} className={`block w-full text-left rounded-lg border p-3 ${selectedReport?.id === report.id ? 'border-blue-600 bg-blue-50' : 'bg-white'}`}>
              <strong>{report.internal_tracking_number || 'Security report'}</strong>
              <div>{report.found_building} — {report.found_location}</div>
              <div className="text-sm">Reported by {report.security_guard_name || report.received_by || 'Security'}</div>
            </button>
          ))}
          {!reportsLoading && reports.length === 0 && <p className="text-sm">No reports awaiting intake.</p>}
        </div>
        {selectedReport && <div className="rounded-lg bg-white border p-3 space-y-2">
          <strong>Processing {selectedReport.internal_tracking_number}</strong>
          <p className="text-sm">Stored at: {selectedReport.stored_location || 'Not specified'}</p>
          <p className="text-sm whitespace-pre-wrap">{selectedReport.notes}</p>
          <div className="flex flex-wrap gap-2">{[...new Set([selectedReport.photo_url, ...(selectedReport.photo_urls || [])])].filter((url): url is string => Boolean(url)).map(url => <a key={url} href={url} target="_blank" rel="noreferrer" className="text-blue-700 underline">Evidence photo</a>)}</div>
          <button type="button" disabled={loading || mediaBusy || isScanning} onClick={() => { resetForm(); setCarrier('Amazon'); setBuilding('Iliahi'); }} className="text-blue-700 underline">Cancel and return to regular intake</button>
        </div>}
      </section>
      <div className="bg-gray-50 border rounded-lg p-3">
        <p className="font-bold text-gray-900">Internal Tracking Number</p>
        <p className="text-sm text-gray-600">{selectedReport ? `Existing number: ${selectedReport.internal_tracking_number || 'Not assigned'}` : 'Generated automatically when saved to Supabase.'}</p>
        {lastInternalNumber && <p className="font-bold text-blue-700 mt-1">Last saved: {lastInternalNumber}</p>}
      </div>
      <ConfiguredLayout
        configuration={{ ...configuration, sections: configuration.sections.map(section => ({ ...section, fields: section.fields.filter(f => !(f.is_system && f.field_key === 'carrier_type')) })) }}
        disabled={loading}
        renderSystemField={configuredField => {
          switch (configuredField.field_key) {
            case 'tracking_number': return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('tracking_number', 'Tracking Number / Barcode')} *
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={trackingNum}
            onChange={(e) => setTrackingNum(e.target.value)}
            required
            className="w-full min-w-0 sm:flex-1 p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder={placeholder('tracking_number', 'Scan or type tracking #')}
            inputMode={keyboard('tracking_number')}
          />
          <button
            type="button"
            onClick={isScanning ? stopScanner : startScanner}
            className={`w-full sm:w-auto sm:shrink-0 px-5 py-3 rounded-lg font-bold text-base text-white shadow ${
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

            <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-900 px-3 py-2 text-white">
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
            );
            case 'recipient_name': return (
<div className="space-y-3">        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">{label('recipient_name', 'Addressee')}</label>
          <input
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            required
            className="w-full min-w-0 max-w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder={placeholder('recipient_name', 'e.g. John Doe')}
            inputMode={keyboard('recipient_name')}
          />
        </div>        <EmailLookupInput
          directory={localDirectory}
          onSelect={(person) => {
            if (!recipient.trim()) setRecipient(person.name);
            if (visibleKeys.has('recipient_email')) setRecipientEmail(person.email);
            if (person.building) setBuilding(person.building);
            if (visibleKeys.has('room_number') && person.room_number && !roomNumber.trim()) setRoomNumber(person.room_number);
          }}
        /></div>
            );
            case 'recipient_email': if (['text', 'textarea', 'email', 'dropdown'].includes(configuredField.field_type)) return <DynamicField field={configuredField} value={recipientEmail} onChange={value => setRecipientEmail(typeof value === 'string' ? value : '')} disabled={loading} />; return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">{label('recipient_email', 'Addressee Email')}</label>
        <input
          type="email"
          value={recipientEmail}
          onChange={(e) => setRecipientEmail(e.target.value)}
          className="w-full min-w-0 max-w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder={placeholder('recipient_email', 'e.g. jdoe@hawaii.edu (auto-saves for future lookups)')}
            inputMode={keyboard('recipient_email')}
        />
      </div>
            );
            case 'carrier': return (
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">{label('carrier', 'Company')} *</label>
          <select
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
            className="w-full min-w-0 max-w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
            {!companyOptions.some((item) => item.value === carrier) && (
              <option value={carrier} disabled>Select an option</option>
            )}
            {companyOptions.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          {carrier === 'Other' && (
            <input
              type="text"
              value={customCarrier}
              onChange={(e) => setCustomCarrier(e.target.value)}
              required
              placeholder="Enter custom carrier..."
              className="mt-2.5 w-full min-w-0 max-w-full p-3 text-base border-2 border-blue-400 rounded-lg font-semibold bg-blue-50/50 focus:outline-none"
            />
          )}
        </div>
            );
            case 'building': return (
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">{label('building', 'Building')} *</label>
          <select
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
            className="w-full min-w-0 max-w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
          >
            {!buildingOptions.some((item) => item.value === building) && (
              <option value={building} disabled>Select an option</option>
            )}
            {buildingOptions.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
            );
            case 'room_number': if (['text', 'textarea', 'dropdown'].includes(configuredField.field_type)) return <DynamicField field={configuredField} value={roomNumber} onChange={value => setRoomNumber(typeof value === 'string' ? value : '')} disabled={loading} />; return (
        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">{label('room_number', 'Room Number')}</label>
          <input
            type="text"
            value={roomNumber}
            onChange={(e) => setRoomNumber(e.target.value)}
            className="w-full min-w-0 max-w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            placeholder={placeholder('room_number', 'e.g. 102 or 204B')}
            inputMode={keyboard('room_number')}
          />
        </div>
            );
            case 'received_by': return (
<div className="space-y-3">        <div>
          <label className="block text-base font-bold text-gray-900 mb-1.5">{label('received_by', 'Received By (Staff)')} *</label>
          <p className="text-sm text-gray-600 mb-2">Select all staff members who received the package.</p>
          <div role="group" aria-label="Receiving staff" className="space-y-2 border-2 border-gray-400 rounded-lg p-3 max-h-64 overflow-y-auto">
            {staffLoading && <p>Loading staff...</p>}
            {staff.map(member => (
              <label key={member.id} className="flex flex-wrap items-center gap-3 p-2 rounded hover:bg-gray-100 cursor-pointer">
                <input type="checkbox" checked={staffIds.includes(member.id)} disabled={staffLoading || loading}
                  onChange={e => { const checked = e.target.checked; setStaffIds(previous => checked ? [...new Set([...previous, member.id])] : previous.filter(id => id !== member.id)); }}
                  className="h-5 w-5" />
                <span>{member.name} — {member.position}</span>
              </label>
            ))}
          </div>
          <p className="text-sm text-gray-600 mt-2">{staffIds.length} selected</p>
          {staffError && <p className="text-sm text-red-700 mt-2">{staffError}</p>}
          <button type="button" onClick={() => void loadStaff()} disabled={!isOnline || staffLoading || loading} className="text-sm text-blue-700 underline mt-2">Refresh staff roster</button>
        </div>
        </div>
            );
            case 'notes': if (['text', 'textarea', 'dropdown'].includes(configuredField.field_type)) return <DynamicField field={configuredField} value={notes} onChange={value => setNotes(typeof value === 'string' ? value : '')} disabled={loading} />; return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">{label('notes', 'Additional Comments / Notes')}</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full min-w-0 max-w-full p-3 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          placeholder={placeholder('notes', 'e.g. Fragile, oversized box, perishable...')}
            inputMode={keyboard('notes')}
        />
      </div>
            );
            case 'intake_photos': return (
      <div>
        <label className="block text-base font-bold text-gray-900 mb-1.5">
          {label('intake_photos', 'Package Photos')} (Optional, up to {MAX_INTAKE_PHOTOS} — {photoFiles.length} added)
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
            );
            default: return null;
          }
        }}
        renderCustomField={configuredField => (
          <div key={`${configuredField.field_key}:${mediaReset}`}>
            {renderCustomField({
              field: configuredField,
              value: dynamic.values[configuredField.field_key],
              error: dynamic.errors[configuredField.field_key],
              onChange: value => dynamic.setValue(configuredField.field_key, value),
              disabled: loading || !isOnline,
            })}
          </div>
        )}
      />
      {dynamic.errors._form && <p role="alert" className="text-red-700">{dynamic.errors._form}</p>}
      </fieldset>
      <button
        type="submit"
        disabled={loading || mediaBusy || staffLoading || !validStaffSelection || !isOnline}
        className="w-full bg-blue-700 hover:bg-blue-800 text-white p-3.5 rounded-xl font-bold text-lg shadow-md transition-all"
      >
        {loading
          ? 'Saving Package...'
          : isOnline
            ? (selectedReport ? 'Complete Security Report Intake' : 'Log Package')
            : 'Reconnect to Save Package'}
      </button>
    </form>
  );
}
