'use client';
import { useState } from 'react';
import DynamicRecordViewer from '@/components/records/DynamicRecordViewer';
import { createWorker } from 'tesseract.js';
import { resolveMediaReference } from '@/lib/universalMedia';
import { useEffect } from 'react';
import { PackageItem } from '@/types/mailroom';
import { formatDateTime } from '@/lib/media';

interface Props {
  packages: PackageItem[];
  onExtractedTrackingNumber?: (trackingNumber: string, pkg: PackageItem) => void;
}

function extractTrackingNumberFromText(rawText: string): string | null {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  const candidates = cleaned.match(/[A-Z0-9-]{8,34}/gi) || [];

  const best = candidates.find((token) => {
    const alnum = token.replace(/-/g, '');
    return alnum.length >= 10 && /\d{6,}/.test(alnum);
  });

  return best ? best.replace(/[^A-Z0-9]/gi, '').toUpperCase() : null;
}

async function resolveAccessiblePhotoUrl(raw: string): Promise<string> {
  return resolveMediaReference(raw, 'package-photos');
}

function ResolvedImage({ raw, alt, className }: { raw: string; alt: string; className: string }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setUrl(''); setFailed(false);
    resolveAccessiblePhotoUrl(raw).then(value => { if (active) setUrl(value); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [raw]);
  return url ? <img src={url} alt={alt} className={className} /> : <span className="text-xs text-gray-500">{failed ? 'Media unavailable' : 'Loading media…'}</span>;
}

async function openPhoto(raw: string) {
  const tab = window.open('about:blank', '_blank');
  if (!tab) { alert('Allow popups to view the photo.'); return; }
  tab.opener = null;
  try { tab.location.href = await resolveAccessiblePhotoUrl(raw); }
  catch { tab.close(); alert('Photo unavailable.'); }
}

async function readTrackingNumberFromImageUrl(imageUrl: string): Promise<string | null> {
  const accessibleUrl = await resolveAccessiblePhotoUrl(imageUrl);
  const worker = await createWorker('eng');
  try {
    const {
      data: { text },
    } = await worker.recognize(accessibleUrl);
    return extractTrackingNumberFromText(text);
  } finally {
    await worker.terminate();
  }
}

export default function PackageLogTable({ packages, onExtractedTrackingNumber }: Props) {
  const [selectedRecord, setSelectedRecord] = useState<PackageItem | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Delivered'>('All');
  const [selectedSignature, setSelectedSignature] = useState<{
    url: string;
    recipientName: string;
    deliveredAt?: string | null;
    deliveredBy?: string | null;
  } | null>(null);
  const [selectedPhotos, setSelectedPhotos] = useState<{
    title: string;
    recipientName: string;
    trackingNumber: string;
    urls: string[];
    pkg?: PackageItem;
  } | null>(null);
  const [readingPhotoIndex, setReadingPhotoIndex] = useState<number | null>(null);
  const [ocrResults, setOcrResults] = useState<Record<number, string>>({});

  async function handleReadNumberFromPhoto(url: string, index: number) {
    if (readingPhotoIndex !== null) return;
    setReadingPhotoIndex(index);
    try {
      const detected = await readTrackingNumberFromImageUrl(url);
      if (detected) {
        setOcrResults((prev) => ({ ...prev, [index]: detected }));
        if (selectedPhotos?.pkg && onExtractedTrackingNumber) {
          onExtractedTrackingNumber(detected, selectedPhotos.pkg);
        }
      } else {
        alert('Could not read a tracking number from this photo.');
      }
    } catch {
      alert('Failed to read text from photo. Check your Supabase RLS SELECT policy for package-photos.');
    } finally {
      setReadingPhotoIndex(null);
    }
  }

  const filteredHistory = packages.filter((p) => {
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    const q = historySearch.toLowerCase();
    const record = p as PackageItem & Record<string, unknown>;
    const pickedUpBy = typeof record.picked_up_by === 'string' ? record.picked_up_by : '';
    const matchesQuery =
      p.recipient_name?.toLowerCase().includes(q) ||
      p.recipient_email?.toLowerCase().includes(q) ||
      p.tracking_number?.toLowerCase().includes(q) ||
      p.building?.toLowerCase().includes(q) ||
      p.received_by?.toLowerCase().includes(q) ||
      p.delivered_by?.toLowerCase().includes(q) ||
      pickedUpBy.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  function getSignatureUrl(pkg: PackageItem): string | null {
    const record = pkg as PackageItem & Record<string, unknown>;
    const raw =
      record.signature_url ??
      record.recipient_signature ??
      record.signature ??
      record.signature_data;

    if (typeof raw !== 'string') return null;

    const trimmed = raw.trim();
    if (!trimmed) return null;

    const match = trimmed.match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/);
    if (match) {
      return match[1].trim().length > 0 ? trimmed : null;
    }

    if (trimmed.startsWith('data:image/') || trimmed.startsWith('http')) {
      return trimmed;
    }

    return /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(trimmed) ? `data:image/png;base64,${trimmed}` : trimmed;
  }

  function getIntakePhotoUrls(pkg: PackageItem): string[] {
    const record = pkg as PackageItem & Record<string, unknown>;
    const arr = record.photo_urls;
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
    }
    return pkg.photo_url ? [pkg.photo_url] : [];
  }

  function getDeliveryPhotoUrls(pkg: PackageItem): string[] {
    const record = pkg as PackageItem & Record<string, unknown>;
    const arr = record.delivery_photo_urls;
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
    }
    return pkg.delivery_photo_url ? [pkg.delivery_photo_url] : [];
  }

  function getPickedUpBy(pkg: PackageItem): string | null {
    if (pkg.status !== 'Delivered') return null;
    const record = pkg as PackageItem & Record<string, unknown>;
    const explicit =
      typeof record.picked_up_by === 'string' && record.picked_up_by.trim().length > 0
        ? record.picked_up_by.trim()
        : null;
    return explicit || pkg.recipient_name || null;
  }

  return (
    <div className="mt-8 bg-white p-7 rounded-xl shadow-lg border border-gray-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <h2 className="text-xl font-extrabold text-gray-900">
          Logged Packages ({filteredHistory.length})
        </h2>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search name, pickup person, staff..."
            className="p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Pending' | 'Delivered')}
            className="p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white focus:outline-none"
          >
            <option value="All">All</option>
            <option value="Pending">Pending</option>
            <option value="Delivered">Delivered</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-base text-left border-collapse">
          <thead>
            <tr className="border-b-2 border-gray-300 bg-gray-100 text-gray-900 font-extrabold">
              <th className="p-3">Recipient</th>
              <th className="p-3">Location</th>
              <th className="p-3">Tracking</th>
              <th className="p-3">Received</th>
              <th className="p-3">Picked Up By</th>
              <th className="p-3">Released (HST)</th>
              <th className="p-3">Release Method</th>
              <th className="p-3">Intake Photo</th>
              <th className="p-3">Delivery Photo</th>
              <th className="p-3">Signature</th>
              <th className="p-3">Status</th>
              <th className="p-3">Form details</th>
            </tr>
          </thead>
          <tbody className="font-semibold text-gray-800">
            {filteredHistory.map((p) => {
              const signatureUrl = getSignatureUrl(p);
              const intakePhotos = getIntakePhotoUrls(p);
              const deliveryPhotos = getDeliveryPhotoUrls(p);
              const pickedUpBy = getPickedUpBy(p);
               const releaseMethod = (
  p as PackageItem & {
    release_method?: string | null;
  }
).release_method;
              return (
                <tr key={p.id} className="border-b border-gray-200 hover:bg-gray-50">
                  <td className="p-3">
                    <div className="font-bold text-gray-900">{p.recipient_name}</div>
                    <div className="text-sm font-semibold text-gray-600">
                      {p.recipient_position} {p.recipient_email ? `• ${p.recipient_email}` : ''}
                    </div>
                  </td>
                  <td className="p-3 text-sm font-semibold">
                    {p.building} {p.room_number ? `Rm ${p.room_number}` : ''}
                  </td>
                  <td className="p-3">
                    <div className="font-mono text-sm font-bold text-gray-900">
                      {p.tracking_number}
                    </div>
                    <div className="text-sm font-semibold text-gray-600">
                      {p.carrier} {p.carrier_type ? `(${p.carrier_type})` : ''}
                    </div>
                    {p.notes && (
                      <div className="text-sm font-bold text-amber-800 mt-0.5">Note: {p.notes}</div>
                    )}
                  </td>
                  <td className="p-3 text-sm font-semibold text-gray-700">
                    <div>{formatDateTime(p.received_at)}</div>
                    {p.received_by && (
                      <div className="text-gray-500 font-bold">By: {p.received_by}</div>
                    )}
                  </td>
                  <td className="p-3 text-sm font-semibold text-gray-800">
                    {pickedUpBy ? (
                      <div className="font-bold text-gray-900">{pickedUpBy}</div>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="p-3 text-sm font-semibold text-gray-700">
                    {p.status === 'Delivered' ? (
                      <>
                        <div>{formatDateTime(p.delivered_at)}</div>
                        {p.delivered_by && (
                          <div className="text-gray-500 font-bold">By: {p.delivered_by}</div>
                        )}
                      </>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="p-3 text-sm font-semibold">
  {releaseMethod || '—'}
</td>

<td className="p-3 text-sm">
  {intakePhotos.length > 0 ? (
    <button
      type="button"
                        onClick={() => {
                          setOcrResults({});
                          setSelectedPhotos({
                            title: 'Intake Photos',
                            recipientName: p.recipient_name || 'Recipient',
                            trackingNumber: p.tracking_number,
                            urls: intakePhotos,
                            pkg: p,
                          });
                        }}
                        className="text-blue-700 hover:text-blue-900 font-bold underline"
                      >
                        View{intakePhotos.length > 1 ? ` (${intakePhotos.length})` : ''}
                      </button>
                    ) : (
                      <span className="text-gray-400 font-semibold">None</span>
                    )}
                  </td>
                  <td className="p-3 text-sm">
                    {deliveryPhotos.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOcrResults({});
                          setSelectedPhotos({
                            title: 'Delivery Photos',
                            recipientName: p.recipient_name || 'Recipient',
                            trackingNumber: p.tracking_number,
                            urls: deliveryPhotos,
                            pkg: p,
                          });
                        }}
                        className="text-green-700 hover:text-green-900 font-bold underline"
                      >
                        View{deliveryPhotos.length > 1 ? ` (${deliveryPhotos.length})` : ''}
                      </button>
                    ) : (
                      <span className="text-gray-400 font-semibold">None</span>
                    )}
                  </td>
                  <td className="p-3 text-sm">
                    {signatureUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedSignature({
                            url: signatureUrl,
                            recipientName: pickedUpBy || p.recipient_name || 'Recipient',
                            deliveredAt: p.delivered_at,
                            deliveredBy: p.delivered_by,
                          })
                        }
                        className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-blue-800 font-bold border border-slate-300"
                      >
                        <ResolvedImage
                          raw={signatureUrl}
                          alt={`Signature for ${pickedUpBy || p.recipient_name}`}
                          className="h-6 w-14 object-contain bg-white rounded border border-slate-200 px-0.5"
                        />
                        <span>View</span>
                      </button>
                    ) : (
                      <span className="text-gray-400 font-semibold">—</span>
                    )}
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-3 py-1 text-xs rounded-full font-extrabold uppercase tracking-wider ${
                        p.status === 'Pending'
                          ? 'bg-amber-200 text-amber-900'
                          : 'bg-green-200 text-green-900'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="p-3"><button type="button" className="text-blue-700 underline" onClick={() => setSelectedRecord(p)}>Details</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedRecord && <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl p-5 w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-3">
          <div className="flex justify-between"><h3 className="font-bold">Form details — {selectedRecord.tracking_number || selectedRecord.id}</h3><button type="button" onClick={() => setSelectedRecord(null)}>Close</button></div>
          <DynamicRecordViewer packageId={selectedRecord.id} deliveryId={selectedRecord.delivery_id} externalPickupId={(selectedRecord as PackageItem & {external_pickup_id?: string | null}).external_pickup_id}/>
        </div>
      </div>}
      {/* Multi-Photo Preview Modal */}
      {selectedPhotos && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setSelectedPhotos(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border-2 border-slate-200 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-xl font-extrabold text-gray-900">
                  {selectedPhotos.title} ({selectedPhotos.urls.length})
                </h3>
                <p className="text-base font-bold text-gray-700">
                  {selectedPhotos.recipientName} •{' '}
                  <span className="font-mono">{selectedPhotos.trackingNumber}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPhotos(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-base font-extrabold text-gray-800"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {selectedPhotos.urls.map((url, index) => (
                <div
                  key={`${url}-${index}`}
                  className="bg-slate-50 border-2 border-slate-200 rounded-xl p-2.5 flex flex-col"
                >
                  <button type="button" onClick={() => void openPhoto(url)} className="block">
                    <ResolvedImage
                      raw={url}
                      alt={`${selectedPhotos.title} ${index + 1}`}
                      className="w-full h-60 object-contain bg-white rounded-lg border border-slate-200"
                    />
                  </button>
                  <div className="mt-2 flex items-center justify-between gap-2 px-1">
                    <span className="text-sm font-bold text-gray-700">Photo {index + 1}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleReadNumberFromPhoto(url, index)}
                        disabled={readingPhotoIndex !== null}
                        className="text-sm font-bold text-emerald-700 hover:text-emerald-900 underline disabled:opacity-50"
                      >
                        {readingPhotoIndex === index ? 'Reading #...' : 'Read # from Photo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void openPhoto(url)}
                        className="text-sm font-bold text-blue-700 underline"
                      >
                        Open Full Size
                      </button>
                    </div>
                  </div>
                  {ocrResults[index] && (
                    <div className="mt-2 px-2 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-mono font-bold text-emerald-900">
                      Detected #: {ocrResults[index]}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Signature Preview Modal */}
      {selectedSignature && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setSelectedSignature(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border-2 border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-xl font-extrabold text-gray-900">
                  Delivery Signature
                </h3>
                <p className="text-base font-bold text-gray-700">
                  {selectedSignature.recipientName}
                </p>
                {selectedSignature.deliveredAt && (
                  <p className="text-sm font-semibold text-gray-500 mt-0.5">
                    Delivered: {formatDateTime(selectedSignature.deliveredAt)}
                    {selectedSignature.deliveredBy ? ` • By: ${selectedSignature.deliveredBy}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSignature(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-base font-extrabold text-gray-800"
              >
                Close
              </button>
            </div>

            <div className="bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl p-4 flex items-center justify-center min-h-48">
              <ResolvedImage
                raw={selectedSignature.url}
                alt={`Signature for ${selectedSignature.recipientName}`}
                className="max-h-56 w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
