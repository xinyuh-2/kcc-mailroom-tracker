'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry, PackageItem } from '@/types/mailroom';
import { formatDateTime } from '@/lib/media';
import IntakeTab from '@/components/IntakeTab';
import DeliveryTab from '@/components/DeliveryTab';

// Optional simple passcode gate (set NEXT_PUBLIC_ADMIN_PIN in .env.local, defaults to 8080)
const ADMIN_PIN = process.env.NEXT_PUBLIC_ADMIN_PIN || '8080';

export default function AdminDashboardPage() {
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');

  const [activeView, setActiveView] = useState<'records' | 'intake' | 'delivery'>('records');
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Delivered'>('All');

  // Edit modal state
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Media preview modal state
  const [mediaModal, setMediaModal] = useState<{
    title: string;
    subtitle: string;
    imageUrls: string[];
    signatureUrl: string | null;
  } | null>(null);

  async function loadAllData() {
    setLoading(true);
    const [pkgRes, dirRes] = await Promise.all([
      supabase.from('packages').select('*').order('received_at', { ascending: false }),
      supabase.from('directory').select('*').order('name', { ascending: true }),
    ]);

    if (pkgRes.data) setPackages(pkgRes.data as PackageItem[]);
    if (dirRes.data) setDirectory(dirRes.data as DirectoryEntry[]);
    setLoading(false);
  }

  useEffect(() => {
    if (unlocked) {
      void loadAllData();
    }
  }, [unlocked]);

  const filteredPackages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packages.filter((p) => {
      const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
      if (!q) return matchesStatus;
      const rec = p as PackageItem & Record<string, unknown>;
      const pickedUpBy = typeof rec.picked_up_by === 'string' ? rec.picked_up_by : '';
      const matchesSearch =
        p.tracking_number?.toLowerCase().includes(q) ||
        p.recipient_name?.toLowerCase().includes(q) ||
        p.recipient_email?.toLowerCase().includes(q) ||
        p.building?.toLowerCase().includes(q) ||
        p.room_number?.toLowerCase().includes(q) ||
        p.carrier?.toLowerCase().includes(q) ||
        p.received_by?.toLowerCase().includes(q) ||
        p.delivered_by?.toLowerCase().includes(q) ||
        pickedUpBy.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [packages, search, statusFilter]);

  async function resolveSignedUrl(urlOrPath: string): Promise<string> {
    if (urlOrPath.startsWith('data:') || urlOrPath.startsWith('blob:')) return urlOrPath;
    const marker = '/package-photos/';
    const idx = urlOrPath.indexOf(marker);
    const objectPath =
      idx !== -1
        ? decodeURIComponent(urlOrPath.slice(idx + marker.length).split('?')[0])
        : !urlOrPath.startsWith('http')
          ? urlOrPath
          : null;

    if (!objectPath) return urlOrPath;

    const { data } = await supabase.storage
      .from('package-photos')
      .createSignedUrl(objectPath, 300);

    return data?.signedUrl || urlOrPath;
  }

  async function openPackageMedia(pkg: PackageItem) {
    const rec = pkg as PackageItem & Record<string, unknown>;

    const rawIntake = Array.isArray(rec.photo_urls)
      ? (rec.photo_urls as string[])
      : pkg.photo_url
        ? [pkg.photo_url]
        : [];
    const rawDelivery = Array.isArray(rec.delivery_photo_urls)
      ? (rec.delivery_photo_urls as string[])
      : pkg.delivery_photo_url
        ? [pkg.delivery_photo_url]
        : [];

    const combinedRaw = [...rawIntake, ...rawDelivery].filter(Boolean);
    const resolvedImages = await Promise.all(combinedRaw.map(resolveSignedUrl));

    const rawSig =
      (rec.signature_url as string) ||
      (rec.recipient_signature as string) ||
      (rec.signature as string) ||
      (rec.signature_data as string) ||
      '';

    let signatureUrl: string | null = null;
    if (rawSig.trim()) {
      signatureUrl =
        rawSig.startsWith('data:image/') || rawSig.startsWith('http')
          ? rawSig
          : `data:image/png;base64,${rawSig.trim()}`;
    }

    setMediaModal({
      title: `Package #${pkg.tracking_number}`,
      subtitle: `${pkg.recipient_name || 'Unknown'} • ${pkg.building || ''} ${pkg.room_number || ''}`,
      imageUrls: resolvedImages,
      signatureUrl,
    });
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPkg) return;
    setSavingEdit(true);

    const rec = editingPkg as PackageItem & Record<string, unknown>;
    const { error } = await supabase
      .from('packages')
      .update({
        tracking_number: editingPkg.tracking_number,
        recipient_name: editingPkg.recipient_name,
        recipient_email: editingPkg.recipient_email,
        building: editingPkg.building,
        room_number: editingPkg.room_number,
        carrier: editingPkg.carrier,
        carrier_type: editingPkg.carrier_type,
        received_by: editingPkg.received_by,
        delivered_by: editingPkg.delivered_by || null,
        picked_up_by: (rec.picked_up_by as string) || null,
        status: editingPkg.status,
        notes: editingPkg.notes,
      })
      .eq('id', editingPkg.id);

    setSavingEdit(false);
    if (error) {
      alert('Failed to update record: ' + error.message);
      return;
    }

    setEditingPkg(null);
    await loadAllData();
  }

  async function handleDeletePackage(pkg: PackageItem) {
    const confirmed = window.confirm(
      `Delete package ${pkg.tracking_number} for ${pkg.recipient_name}? This cannot be undone.`
    );
    if (!confirmed) return;

    const { error } = await supabase.from('packages').delete().eq('id', pkg.id);
    if (error) {
      alert('Delete failed: ' + error.message);
      return;
    }
    await loadAllData();
  }

  function exportToCsv(rows: PackageItem[]) {
    const headers = [
      'Tracking Number',
      'Status',
      'Recipient Name',
      'Recipient Email',
      'Building',
      'Room',
      'Carrier',
      'Service Type',
      'Received At',
      'Received By',
      'Delivered At',
      'Delivered By',
      'Picked Up By',
      'Notes',
      'Has Signature',
      'Intake Photo URL',
      'Delivery Photo URL',
    ];

    const escapeCsv = (val: unknown) => {
      const str = val == null ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const lines = [
      headers.join(','),
      ...rows.map((p) => {
        const rec = p as PackageItem & Record<string, unknown>;
        const hasSig = Boolean(
          rec.signature_url || rec.recipient_signature || rec.signature || rec.signature_data
        );
        return [
          p.tracking_number,
          p.status,
          p.recipient_name,
          p.recipient_email,
          p.building,
          p.room_number,
          p.carrier,
          p.carrier_type,
          p.received_at,
          p.received_by,
          p.delivered_at,
          p.delivered_by,
          rec.picked_up_by,
          p.notes,
          hasSig ? 'Yes' : 'No',
          p.photo_url,
          p.delivery_photo_url,
        ]
          .map(escapeCsv)
          .join(',');
      }),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mailroom-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!unlocked) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pinInput === ADMIN_PIN) {
              setUnlocked(true);
            } else {
              alert('Incorrect Manager PIN');
            }
          }}
          className="bg-white p-7 rounded-2xl shadow-lg border border-gray-200 max-w-sm w-full space-y-4"
        >
          <h1 className="text-xl font-extrabold text-gray-900">Manager Admin Access</h1>
          <p className="text-sm font-semibold text-gray-600">
            Enter the manager PIN to manage records, view signatures/photos, and export reports.
          </p>
          <input
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Enter PIN"
            className="w-full p-3 text-base border-2 border-gray-400 rounded-lg font-bold tracking-widest focus:border-blue-600 focus:outline-none"
            required
          />
          <button
            type="submit"
            className="w-full bg-gray-900 hover:bg-black text-white py-3 rounded-xl font-bold text-base"
          >
            Unlock Admin
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Bar */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900">Mailroom Manager Console</h1>
            <p className="text-sm font-semibold text-gray-600">
              Full database control • {packages.length} total packages ({packages.filter((p) => p.status === 'Pending').length} pending)
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveView('records')}
              className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
                activeView === 'records'
                  ? 'bg-blue-700 text-white'
                  : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
              }`}
            >
              All Records &amp; Edit
            </button>
            <button
              type="button"
              onClick={() => setActiveView('intake')}
              className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
                activeView === 'intake'
                  ? 'bg-blue-700 text-white'
                  : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
              }`}
            >
              + Add / Intake Tab
            </button>
            <button
              type="button"
              onClick={() => setActiveView('delivery')}
              className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
                activeView === 'delivery'
                  ? 'bg-blue-700 text-white'
                  : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
              }`}
            >
              Delivery / Release Tab
            </button>
            <button
              type="button"
              onClick={() => exportToCsv(filteredPackages)}
              className="px-4 py-2.5 rounded-lg font-bold text-sm bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Export CSV ({filteredPackages.length})
            </button>
          </div>
        </div>

        {/* Embedded Intake Tab */}
        {activeView === 'intake' && (
          <IntakeTab directory={directory} onSaved={loadAllData} />
        )}

        {/* Embedded Delivery Tab */}
        {activeView === 'delivery' && (
         <DeliveryTab packages={packages} directory={directory} onSaved={loadAllData} />
        )}

        {/* Master Editable Table */}
        {activeView === 'records' && (
          <div className="bg-white p-6 rounded-xl shadow border border-gray-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tracking #, recipient, building, staff..."
                className="flex-1 p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
              />
              <div className="flex gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Pending' | 'Delivered')}
                  className="p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white"
                >
                  <option value="All">All Statuses</option>
                  <option value="Pending">Pending Only</option>
                  <option value="Delivered">Delivered Only</option>
                </select>
                <button
                  type="button"
                  onClick={() => void loadAllData()}
                  className="px-4 py-2.5 rounded-lg font-bold text-sm bg-gray-900 text-white hover:bg-black"
                >
                  Refresh
                </button>
              </div>
            </div>

            {loading ? (
              <p className="text-center py-8 font-bold text-gray-600">Loading mailroom records...</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-gray-300 bg-gray-100 text-gray-900 font-extrabold">
                      <th className="p-3">Tracking &amp; Carrier</th>
                      <th className="p-3">Recipient</th>
                      <th className="p-3">Location</th>
                      <th className="p-3">Intake / Delivery</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Photos &amp; Sig</th>
                      <th className="p-3 text-right">Manager Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 font-semibold text-gray-800">
                    {filteredPackages.map((pkg) => (
                      <tr key={pkg.id} className="hover:bg-gray-50">
                        <td className="p-3">
                          <div className="font-mono font-bold text-gray-900">{pkg.tracking_number}</div>
                          <div className="text-xs text-gray-600">
                            {pkg.carrier} {pkg.carrier_type ? `(${pkg.carrier_type})` : ''}
                          </div>
                          {pkg.notes && (
                            <div className="text-xs font-bold text-amber-800 mt-0.5">Note: {pkg.notes}</div>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-gray-900">{pkg.recipient_name}</div>
                          <div className="text-xs text-gray-600">{pkg.recipient_email || 'No email'}</div>
                        </td>
                        <td className="p-3">
                          {pkg.building} {pkg.room_number ? `Rm ${pkg.room_number}` : ''}
                        </td>
                        <td className="p-3 text-xs">
                          <div>In: {formatDateTime(pkg.received_at)} ({pkg.received_by || '—'})</div>
                          {pkg.status === 'Delivered' && (
                            <div className="text-green-800 font-bold mt-0.5">
                              Out: {formatDateTime(pkg.delivered_at)} ({pkg.delivered_by || '—'})
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2.5 py-1 text-xs rounded-full font-extrabold uppercase ${
                              pkg.status === 'Pending'
                                ? 'bg-amber-200 text-amber-900'
                                : 'bg-green-200 text-green-900'
                            }`}
                          >
                            {pkg.status}
                          </span>
                        </td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => void openPackageMedia(pkg)}
                            className="text-blue-700 hover:text-blue-900 font-bold underline"
                          >
                            View Media
                          </button>
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingPkg({ ...pkg })}
                            className="px-3 py-1.5 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-900 font-bold text-xs"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePackage(pkg)}
                            className="px-3 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-900 font-bold text-xs"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Edit Record Modal */}
        {editingPkg && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => setEditingPkg(null)}
          >
            <form
              onSubmit={handleSaveEdit}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-gray-200 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b pb-3">
                <h2 className="text-lg font-extrabold text-gray-900">Edit Package Record</h2>
                <button
                  type="button"
                  onClick={() => setEditingPkg(null)}
                  className="text-sm font-bold text-gray-600 hover:text-gray-900"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tracking Number</label>
                  <input
                    type="text"
                    value={editingPkg.tracking_number || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, tracking_number: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-mono font-bold text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Status</label>
                  <select
                    value={editingPkg.status || 'Pending'}
                    onChange={(e) => setEditingPkg({ ...editingPkg, status: e.target.value as 'Pending' | 'Delivered' })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-bold text-sm bg-white"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Delivered">Delivered</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Recipient Name</label>
                  <input
                    type="text"
                    value={editingPkg.recipient_name || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, recipient_name: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Recipient Email</label>
                  <input
                    type="email"
                    value={editingPkg.recipient_email || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, recipient_email: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Building</label>
                  <input
                    type="text"
                    value={editingPkg.building || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, building: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Room Number</label>
                  <input
                    type="text"
                    value={editingPkg.room_number || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, room_number: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Carrier</label>
                  <input
                    type="text"
                    value={editingPkg.carrier || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, carrier: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Received By (Staff)</label>
                  <input
                    type="text"
                    value={editingPkg.received_by || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, received_by: e.target.value })}
                    className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editingPkg.notes || ''}
                  onChange={(e) => setEditingPkg({ ...editingPkg, notes: e.target.value })}
                  className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPkg(null)}
                  className="px-4 py-2 rounded-lg bg-gray-100 font-bold text-sm text-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 font-bold text-sm text-white"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Photos & Signature Preview Modal */}
        {mediaModal && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => setMediaModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-gray-200 space-y-5 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900">{mediaModal.title}</h3>
                  <p className="text-sm font-semibold text-gray-600">{mediaModal.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaModal(null)}
                  className="px-3 py-1.5 rounded-lg bg-gray-100 font-bold text-sm"
                >
                  Close
                </button>
              </div>

              <div>
                <h4 className="text-sm font-extrabold text-gray-800 mb-2">Delivery Signature</h4>
                {mediaModal.signatureUrl ? (
                  <div className="border-2 border-dashed border-gray-300 rounded-xl p-4 bg-gray-50 flex justify-center">
                    <img
                      src={mediaModal.signatureUrl}
                      alt="Recipient signature"
                      className="max-h-44 object-contain"
                    />
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 font-semibold">No signature recorded.</p>
                )}
              </div>

              <div>
                <h4 className="text-sm font-extrabold text-gray-800 mb-2">
                  Intake &amp; Delivery Photos ({mediaModal.imageUrls.length})
                </h4>
                {mediaModal.imageUrls.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {mediaModal.imageUrls.map((url, idx) => (
                      <a
                        key={`${url}-${idx}`}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="block border rounded-xl overflow-hidden bg-gray-50"
                      >
                        <img
                          src={url}
                          alt={`Package photo ${idx + 1}`}
                          className="w-full h-56 object-contain bg-white"
                        />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 font-semibold">No photos uploaded.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}