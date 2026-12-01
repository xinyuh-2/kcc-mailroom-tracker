'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry, PackageItem } from '@/types/mailroom';
import { formatDateTime } from '@/lib/media';
import IntakeTab from '@/components/IntakeTab';
import DeliveryTab from '@/components/DeliveryTab';

// Optional simple passcode gate (set NEXT_PUBLIC_ADMIN_PIN in .env.local, defaults to 8080)
const ADMIN_PIN = process.env.NEXT_PUBLIC_ADMIN_PIN || '8080';

type MediaModalState = {
  title: string;
  subtitle: string;
  arrivalImageUrls: string[];
  deliveryImageUrls: string[];
  signatureUrl: string | null;
};

type AdminPackageRow = PackageItem & {
  manager_notes?: string | null;
  picked_up_by?: string | null;
};

export default function AdminDashboardPage() {
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');

  const [activeView, setActiveView] = useState<'records' | 'intake' | 'delivery'>('records');
  const [packages, setPackages] = useState<AdminPackageRow[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Delivered'>('All');

  // Multi-select state (stores package IDs as strings)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [updatingBulkStatus, setUpdatingBulkStatus] = useState(false);
  const [updatingRowId, setUpdatingRowId] = useState<string | null>(null);

  // Edit modal state
  const [editingPkg, setEditingPkg] = useState<AdminPackageRow | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Media preview modal state with 3 separate sections
  const [mediaModal, setMediaModal] = useState<MediaModalState | null>(null);

  function normalizeList(val: unknown): string[] {
    if (Array.isArray(val)) {
      return val.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0
      );
    }
    if (typeof val === 'string' && val.trim().length > 0) {
      return [val.trim()];
    }
    return [];
  }

  function extractSignatureRaw(pkg: Record<string, unknown>): string {
    return (
      (typeof pkg.signature_url === 'string' && pkg.signature_url) ||
      (typeof pkg.recipient_signature === 'string' && pkg.recipient_signature) ||
      (typeof pkg.signature === 'string' && pkg.signature) ||
      (typeof pkg.signature_data === 'string' && pkg.signature_data) ||
      ''
    );
  }

  function sanitizeFilePart(value: string): string {
    return (value || 'package').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  }

  function guessExtensionFromUrlOrMime(url: string, mimeType?: string): string {
    if (mimeType?.includes('png')) return 'png';
    if (mimeType?.includes('webp')) return 'webp';
    if (mimeType?.includes('gif')) return 'gif';
    if (mimeType?.includes('jpeg') || mimeType?.includes('jpg')) return 'jpg';
    const clean = url.split('?')[0].toLowerCase();
    if (clean.endsWith('.png')) return 'png';
    if (clean.endsWith('.webp')) return 'webp';
    if (clean.endsWith('.gif')) return 'gif';
    if (clean.endsWith('.jpeg')) return 'jpeg';
    return 'jpg';
  }

  async function triggerSingleFileDownload(url: string, filename: string): Promise<void> {
    if (!url) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Fetch failed');
      const blob = await response.blob();
      const ext = guessExtensionFromUrlOrMime(url, blob.type);
      const finalName = filename.includes('.') ? filename : `${filename}.${ext}`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = finalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.target = '_blank';
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  }

  function escapeHtml(val: unknown): string {
    const str = val == null ? '' : String(val);
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function loadAllData() {
    setLoading(true);
    const [pkgRes, delRes, dirRes] = await Promise.all([
      supabase.from('packages').select('*').order('received_at', { ascending: false }),
      supabase.from('deliveries').select('id, signature_url, photo_url, photo_urls'),
      supabase.from('directory').select('*').order('name', { ascending: true }),
    ]);

    const deliveryById = new Map<
      string,
      {
        signature_url: string | null;
        photo_url: string | null;
        photo_urls: string[];
      }
    >();

    for (const del of delRes.data || []) {
      if (del.id) {
        const delUrls =
          Array.isArray(del.photo_urls) && del.photo_urls.length > 0
            ? del.photo_urls
            : del.photo_url
              ? [del.photo_url]
              : [];

        deliveryById.set(del.id, {
          signature_url: del.signature_url ?? null,
          photo_url: delUrls[0] ?? del.photo_url ?? null,
          photo_urls: delUrls,
        });
      }
    }

    const mergedPackages: AdminPackageRow[] = (pkgRes.data || []).map((pkg: any) => {
      const linkedDelivery = pkg.delivery_id ? deliveryById.get(pkg.delivery_id) : undefined;

      const intakeUrls =
        Array.isArray(pkg.photo_urls) && pkg.photo_urls.length > 0
          ? pkg.photo_urls
          : pkg.photo_url
            ? [pkg.photo_url]
            : [];

      const deliveryUrls =
        Array.isArray(pkg.delivery_photo_urls) && pkg.delivery_photo_urls.length > 0
          ? pkg.delivery_photo_urls
          : linkedDelivery?.photo_urls?.length
            ? linkedDelivery.photo_urls
            : pkg.delivery_photo_url
              ? [pkg.delivery_photo_url]
              : linkedDelivery?.photo_url
                ? [linkedDelivery.photo_url]
                : [];

      return {
        ...pkg,
        photo_url: intakeUrls[0] ?? pkg.photo_url ?? null,
        photo_urls: intakeUrls,
        signature_url: pkg.signature_url || linkedDelivery?.signature_url || null,
        delivery_photo_url: deliveryUrls[0] ?? linkedDelivery?.photo_url ?? null,
        delivery_photo_urls: deliveryUrls,
        manager_notes: pkg.manager_notes ?? '',
      };
    });

    setPackages(mergedPackages);
    setSelectedIds((prev) =>
      prev.filter((id) => mergedPackages.some((p) => String(p.id) === id))
    );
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
      const pickedUpBy = typeof p.picked_up_by === 'string' ? p.picked_up_by : '';
      const managerComment = typeof p.manager_notes === 'string' ? p.manager_notes : '';
      const matchesSearch =
        p.tracking_number?.toLowerCase().includes(q) ||
        p.recipient_name?.toLowerCase().includes(q) ||
        p.recipient_email?.toLowerCase().includes(q) ||
        p.building?.toLowerCase().includes(q) ||
        p.room_number?.toLowerCase().includes(q) ||
        p.carrier?.toLowerCase().includes(q) ||
        p.received_by?.toLowerCase().includes(q) ||
        p.delivered_by?.toLowerCase().includes(q) ||
        pickedUpBy.toLowerCase().includes(q) ||
        managerComment.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [packages, search, statusFilter]);

  const filteredIds = useMemo(
    () => filteredPackages.map((p) => String(p.id)),
    [filteredPackages]
  );

  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));

  const selectedPackages = useMemo(
    () => packages.filter((p) => selectedIds.includes(String(p.id))),
    [packages, selectedIds]
  );

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  }

  async function handleQuickStatusChange(
    pkg: AdminPackageRow,
    nextStatus: 'Pending' | 'Delivered'
  ) {
    if (pkg.status === nextStatus) return;
    const rowId = String(pkg.id);
    setUpdatingRowId(rowId);

    const payload: Record<string, unknown> = {
      status: nextStatus,
      delivered_at:
        nextStatus === 'Delivered' ? pkg.delivered_at || new Date().toISOString() : null,
    };

    const { error, count } = await supabase
      .from('packages')
      .update(payload, { count: 'exact' })
      .eq('id', pkg.id);

    setUpdatingRowId(null);

    if (error) {
      alert('Failed to update status: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'Status update did not affect any rows. Check your Supabase RLS UPDATE policy on the packages table.'
      );
      return;
    }

    await loadAllData();
  }

  async function handleBulkStatusUpdate(nextStatus: 'Pending' | 'Delivered') {
    if (selectedIds.length === 0) return;

    setUpdatingBulkStatus(true);
    const payload: Record<string, unknown> = {
      status: nextStatus,
      delivered_at: nextStatus === 'Delivered' ? new Date().toISOString() : null,
    };

    const { error, count } = await supabase
      .from('packages')
      .update(payload, { count: 'exact' })
      .in('id', selectedIds);

    setUpdatingBulkStatus(false);

    if (error) {
      alert('Bulk status update failed: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'No rows were updated. Check your Supabase RLS UPDATE policy on the packages table.'
      );
      return;
    }

    await loadAllData();
  }

  async function resolveSignedUrl(urlOrPath: string): Promise<string> {
    if (!urlOrPath) return '';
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

  async function resolveSignatureSource(rawSig: string): Promise<string> {
    if (!rawSig || !rawSig.trim()) return '';
    const trimmed = rawSig.trim();
    if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:')) {
      return trimmed;
    }
    if (
      trimmed.startsWith('http') ||
      trimmed.includes('/package-photos/') ||
      !trimmed.includes(' ')
    ) {
      const signed = await resolveSignedUrl(trimmed);
      return signed.startsWith('http') || signed.startsWith('data:image/')
        ? signed
        : `data:image/png;base64,${trimmed}`;
    }
    return `data:image/png;base64,${trimmed}`;
  }

  async function openPackageMedia(pkg: AdminPackageRow) {
    const rec = pkg as AdminPackageRow & Record<string, unknown>;

    const rawArrival = Array.from(
      new Set([...normalizeList(rec.photo_urls), ...normalizeList(pkg.photo_url)])
    );
    const rawDelivery = Array.from(
      new Set([
        ...normalizeList(rec.delivery_photo_urls),
        ...normalizeList(pkg.delivery_photo_url),
      ])
    );

    const [arrivalImageUrls, deliveryImageUrls] = await Promise.all([
      Promise.all(rawArrival.map(resolveSignedUrl)),
      Promise.all(rawDelivery.map(resolveSignedUrl)),
    ]);

    const rawSig = extractSignatureRaw(rec);
    const resolvedSig = await resolveSignatureSource(rawSig);

    setMediaModal({
      title: `Package #${pkg.tracking_number}`,
      subtitle: `${pkg.recipient_name || 'Unknown'} • ${pkg.building || ''} ${pkg.room_number || ''}`,
      arrivalImageUrls: arrivalImageUrls.filter(Boolean),
      deliveryImageUrls: deliveryImageUrls.filter(Boolean),
      signatureUrl: resolvedSig || null,
    });
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPkg) return;
    setSavingEdit(true);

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
        picked_up_by: editingPkg.picked_up_by || null,
        status: editingPkg.status,
        delivered_at:
          editingPkg.status === 'Delivered'
            ? editingPkg.delivered_at || new Date().toISOString()
            : null,
        notes: editingPkg.notes,
        manager_notes: editingPkg.manager_notes || null,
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

  async function handleDeletePackage(pkg: AdminPackageRow) {
    const confirmed = window.confirm(
      `Delete package ${pkg.tracking_number} for ${pkg.recipient_name}? This cannot be undone.`
    );
    if (!confirmed) return;

    const { error, count } = await supabase
      .from('packages')
      .delete({ count: 'exact' })
      .eq('id', pkg.id);

    if (error) {
      alert('Delete failed: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'Delete did not remove any rows. Check your Supabase RLS DELETE policy on the packages table.'
      );
      return;
    }

    setSelectedIds((prev) => prev.filter((id) => id !== String(pkg.id)));
    await loadAllData();
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0) return;

    const confirmed = window.confirm(
      `Delete ${selectedIds.length} selected package record(s)? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingBulk(true);
    const { error, count } = await supabase
      .from('packages')
      .delete({ count: 'exact' })
      .in('id', selectedIds);
    setDeletingBulk(false);

    if (error) {
      alert('Bulk delete failed: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'No rows were deleted. Check your Supabase RLS DELETE policy on the packages table.'
      );
      return;
    }

    setSelectedIds([]);
    await loadAllData();
  }

  async function exportToCsv(rows: AdminPackageRow[], filenamePrefix = 'mailroom-export') {
    const dateStamp = new Date().toISOString().slice(0, 10);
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
      'Public Notes',
      'Manager-Only Comment',
      'Has Signature',
      'Downloaded Arrival Files',
      'Downloaded Delivery Files',
      'Downloaded Signature File',
      'Arrival Photo URLs',
      'Delivery Photo URLs',
      'Signature URL / Data',
    ];

    const escapeCsv = (val: unknown) => {
      const str = val == null ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const filesToDownload: { url: string; filename: string }[] = [];

    const enrichedRows = await Promise.all(
      rows.map(async (p) => {
        const rec = p as AdminPackageRow & Record<string, unknown>;
        const tag = sanitizeFilePart(p.tracking_number || String(p.id));

        const rawArrival = Array.from(
          new Set([...normalizeList(rec.photo_urls), ...normalizeList(p.photo_url)])
        );
        const rawDelivery = Array.from(
          new Set([
            ...normalizeList(rec.delivery_photo_urls),
            ...normalizeList(p.delivery_photo_url),
          ])
        );
        const rawSig = extractSignatureRaw(rec);

        const resolvedArrival = await Promise.all(rawArrival.map(resolveSignedUrl));
        const resolvedDelivery = await Promise.all(rawDelivery.map(resolveSignedUrl));
        const resolvedSig = await resolveSignatureSource(rawSig);

        const arrivalNames = resolvedArrival.map((u, idx) => {
          const ext = guessExtensionFromUrlOrMime(u);
          const name = `${tag}-arrival-${idx + 1}.${ext}`;
          if (u) filesToDownload.push({ url: u, filename: name });
          return name;
        });

        const deliveryNames = resolvedDelivery.map((u, idx) => {
          const ext = guessExtensionFromUrlOrMime(u);
          const name = `${tag}-delivery-${idx + 1}.${ext}`;
          if (u) filesToDownload.push({ url: u, filename: name });
          return name;
        });

        let sigFileName = '';
        if (resolvedSig) {
          const ext = guessExtensionFromUrlOrMime(resolvedSig, 'image/png');
          sigFileName = `${tag}-signature.${ext}`;
          filesToDownload.push({ url: resolvedSig, filename: sigFileName });
        }

        return {
          p,
          resolvedSig,
          arrivalNames,
          deliveryNames,
          sigFileName,
          resolvedArrival,
          resolvedDelivery,
        };
      })
    );

    const lines = [
      headers.join(','),
      ...enrichedRows.map(
        ({
          p,
          resolvedSig,
          arrivalNames,
          deliveryNames,
          sigFileName,
          resolvedArrival,
          resolvedDelivery,
        }) =>
          [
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
            p.picked_up_by,
            p.notes,
            p.manager_notes,
            resolvedSig ? 'Yes' : 'No',
            arrivalNames.join(' | '),
            deliveryNames.join(' | '),
            sigFileName,
            resolvedArrival.join(' | '),
            resolvedDelivery.join(' | '),
            resolvedSig,
          ]
            .map(escapeCsv)
            .join(',')
      ),
    ];

    const csvBlob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const csvUrl = URL.createObjectURL(csvBlob);
    const csvLink = document.createElement('a');
    csvLink.href = csvUrl;
    csvLink.download = `${filenamePrefix}-${dateStamp}.csv`;
    document.body.appendChild(csvLink);
    csvLink.click();
    csvLink.remove();
    setTimeout(() => URL.revokeObjectURL(csvUrl), 1500);

    for (const item of filesToDownload) {
      await triggerSingleFileDownload(item.url, item.filename);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  async function exportToPdf(rows: AdminPackageRow[], reportTitle = 'Mailroom Report') {
    const printWindow = window.open('', '_blank', 'width=1024,height=800');
    if (!printWindow) {
      alert('Pop-up blocked. Allow pop-ups for this site to export a PDF.');
      return;
    }

    printWindow.document.write(
      '<html><head><title>Generating PDF...</title></head><body style="font-family:sans-serif;padding:24px;">Preparing mailroom PDF report with photos and signatures...</body></html>'
    );

    const cardsHtml = await Promise.all(
      rows.map(async (p) => {
        const rec = p as AdminPackageRow & Record<string, unknown>;
        const rawArrival = Array.from(
          new Set([...normalizeList(rec.photo_urls), ...normalizeList(p.photo_url)])
        );
        const rawDelivery = Array.from(
          new Set([
            ...normalizeList(rec.delivery_photo_urls),
            ...normalizeList(p.delivery_photo_url),
          ])
        );
        const rawSig = extractSignatureRaw(rec);

        const [arrivalUrls, deliveryUrls, sigUrl] = await Promise.all([
          Promise.all(rawArrival.map(resolveSignedUrl)),
          Promise.all(rawDelivery.map(resolveSignedUrl)),
          resolveSignatureSource(rawSig),
        ]);

        const arrivalImgs = arrivalUrls
          .filter(Boolean)
          .map(
            (u, i) =>
              `<img src="${escapeHtml(u)}" alt="Arrival ${i + 1}" class="thumb" />`
          )
          .join('');

        const deliveryImgs = deliveryUrls
          .filter(Boolean)
          .map(
            (u, i) =>
              `<img src="${escapeHtml(u)}" alt="Delivery ${i + 1}" class="thumb" />`
          )
          .join('');

        const sigImg = sigUrl
          ? `<img src="${escapeHtml(sigUrl)}" alt="Signature" class="sig" />`
          : '<span class="muted">No signature</span>';

        return `
          <div class="card">
            <div class="card-head">
              <div>
                <strong>Tracking #${escapeHtml(p.tracking_number)}</strong>
                <span class="badge">${escapeHtml(p.status || 'Pending')}</span>
              </div>
              <div class="muted">${escapeHtml(p.carrier || '')} ${p.carrier_type ? `(${escapeHtml(p.carrier_type)})` : ''}</div>
            </div>
            <div class="meta">
              <div><strong>Recipient:</strong> ${escapeHtml(p.recipient_name)} (${escapeHtml(p.recipient_email || 'No email')})</div>
              <div><strong>Location:</strong> ${escapeHtml(p.building || '')} ${p.room_number ? `Rm ${escapeHtml(p.room_number)}` : ''}</div>
              <div><strong>Received:</strong> ${escapeHtml(formatDateTime(p.received_at))} (${escapeHtml(p.received_by || '—')})</div>
              <div><strong>Delivered:</strong> ${p.status === 'Delivered' ? `${escapeHtml(formatDateTime(p.delivered_at))} (${escapeHtml(p.delivered_by || '—')})` : '—'}</div>
            </div>
            ${p.notes ? `<div class="note"><strong>Public Note:</strong> ${escapeHtml(p.notes)}</div>` : ''}
            ${p.manager_notes ? `<div class="mgr-note"><strong>Manager-Only Comment:</strong> ${escapeHtml(p.manager_notes)}</div>` : ''}
            <div class="media-grid">
              <div>
                <div class="media-title">Arrival Photos (${arrivalUrls.filter(Boolean).length})</div>
                <div class="thumbs">${arrivalImgs || '<span class="muted">None</span>'}</div>
              </div>
              <div>
                <div class="media-title">Delivery Photos (${deliveryUrls.filter(Boolean).length})</div>
                <div class="thumbs">${deliveryImgs || '<span class="muted">None</span>'}</div>
              </div>
              <div>
                <div class="media-title">Signature</div>
                <div class="thumbs">${sigImg}</div>
              </div>
            </div>
          </div>
        `;
      })
    );

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(reportTitle)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; color: #111827; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #4b5563; margin-bottom: 18px; }
    .card { border: 1px solid #d1d5db; border-radius: 10px; padding: 14px; margin-bottom: 16px; page-break-inside: avoid; }
    .card-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e7eb; padding-bottom: 8px; margin-bottom: 10px; }
    .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #e5e7eb; margin-left: 8px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; font-size: 12px; margin-bottom: 8px; }
    .note { font-size: 12px; background: #fffbeb; border: 1px solid #fde68a; padding: 6px 10px; border-radius: 6px; margin-bottom: 6px; }
    .mgr-note { font-size: 12px; background: #f5f3ff; border: 1px solid #ddd6fe; padding: 6px 10px; border-radius: 6px; margin-bottom: 10px; }
    .media-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 8px; }
    .media-title { font-size: 11px; font-weight: 700; margin-bottom: 6px; color: #374151; }
    .thumbs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-height: 60px; }
    .thumb { width: 110px; height: 90px; object-fit: contain; border: 1px solid #e5e7eb; border-radius: 6px; background: #f9fafb; }
    .sig { max-width: 160px; max-height: 80px; object-fit: contain; border: 1px dashed #9ca3af; border-radius: 6px; padding: 4px; background: #fff; }
    .muted { color: #6b7280; font-size: 12px; }
    @media print {
      body { margin: 12px; }
      button { display: none; }
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(reportTitle)}</h1>
  <div class="sub">Generated ${escapeHtml(new Date().toLocaleString())} • ${rows.length} record(s)</div>
  ${cardsHtml.join('')}
  <script>
    window.onload = function () {
      setTimeout(function () {
        window.print();
      }, 500);
    };
  </script>
</body>
</html>`;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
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
              onClick={() => void exportToCsv(filteredPackages, 'mailroom-filtered-export')}
              className="px-4 py-2.5 rounded-lg font-bold text-sm bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Export Filtered CSV ({filteredPackages.length})
            </button>
            <button
              type="button"
              onClick={() => void exportToPdf(filteredPackages, 'Mailroom Filtered Report')}
              className="px-4 py-2.5 rounded-lg font-bold text-sm bg-indigo-700 hover:bg-indigo-800 text-white"
            >
              Export PDF ({filteredPackages.length})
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
                placeholder="Search tracking #, recipient, building, manager note..."
                className="flex-1 p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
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

            {/* Bulk Selection Action Bar */}
            {selectedPackages.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-blue-50 border border-blue-200">
                <div className="text-sm font-extrabold text-blue-950">
                  {selectedPackages.length} log(s) selected
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={updatingBulkStatus}
                    onClick={() => void handleBulkStatusUpdate('Delivered')}
                    className="px-3.5 py-2 rounded-lg bg-green-700 hover:bg-green-800 disabled:opacity-50 text-white font-bold text-xs"
                  >
                    {updatingBulkStatus
                      ? 'Updating...'
                      : `Mark Delivered (${selectedPackages.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={updatingBulkStatus}
                    onClick={() => void handleBulkStatusUpdate('Pending')}
                    className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs"
                  >
                    {updatingBulkStatus
                      ? 'Updating...'
                      : `Mark Pending (${selectedPackages.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportToCsv(selectedPackages, 'mailroom-selected-export')
                    }
                    className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs"
                  >
                    Export Selected CSV ({selectedPackages.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportToPdf(selectedPackages, 'Mailroom Selected Packages')
                    }
                    className="px-3.5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs"
                  >
                    Export Selected PDF ({selectedPackages.length})
                  </button>
                  <button
                    type="button"
                    disabled={deletingBulk}
                    onClick={() => void handleBulkDelete()}
                    className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-xs"
                  >
                    {deletingBulk
                      ? 'Deleting...'
                      : `Delete Selected (${selectedPackages.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="px-3.5 py-2 rounded-lg bg-white hover:bg-gray-100 text-gray-800 border border-gray-300 font-bold text-xs"
                  >
                    Clear Selection
                  </button>
                </div>
              </div>
            )}

            {loading ? (
              <p className="text-center py-8 font-bold text-gray-600">Loading mailroom records...</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-gray-300 bg-gray-100 text-gray-900 font-extrabold">
                      <th className="p-3 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all filtered logs"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAllFiltered}
                          className="h-4 w-4 rounded border-gray-400 cursor-pointer"
                        />
                      </th>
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
                    {filteredPackages.map((pkg) => {
                      const rowId = String(pkg.id);
                      const isChecked = selectedIds.includes(rowId);
                      const isRowUpdating = updatingRowId === rowId;

                      return (
                        <tr
                          key={pkg.id}
                          className={`hover:bg-gray-50 ${isChecked ? 'bg-blue-50/50' : ''}`}
                        >
                          <td className="p-3">
                            <input
                              type="checkbox"
                              aria-label={`Select package ${pkg.tracking_number}`}
                              checked={isChecked}
                              onChange={() => toggleRowSelection(rowId)}
                              className="h-4 w-4 rounded border-gray-400 cursor-pointer"
                            />
                          </td>
                          <td className="p-3">
                            <div className="font-mono font-bold text-gray-900">{pkg.tracking_number}</div>
                            <div className="text-xs text-gray-600">
                              {pkg.carrier} {pkg.carrier_type ? `(${pkg.carrier_type})` : ''}
                            </div>
                            {pkg.notes && (
                              <div className="text-xs font-bold text-amber-800 mt-0.5">Note: {pkg.notes}</div>
                            )}
                            {pkg.manager_notes && (
                              <div className="text-xs font-bold text-purple-900 bg-purple-50 border border-purple-200 rounded px-2 py-1 mt-1">
                                Manager Only: {pkg.manager_notes}
                              </div>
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
                            <select
                              aria-label={`Status for package ${pkg.tracking_number}`}
                              disabled={isRowUpdating}
                              value={pkg.status || 'Pending'}
                              onChange={(e) =>
                                void handleQuickStatusChange(
                                  pkg,
                                  e.target.value as 'Pending' | 'Delivered'
                                )
                              }
                              className={`px-2.5 py-1 text-xs rounded-full font-extrabold uppercase border cursor-pointer disabled:opacity-50 ${
                                pkg.status === 'Pending'
                                  ? 'bg-amber-200 text-amber-900 border-amber-300'
                                  : 'bg-green-200 text-green-900 border-green-300'
                              }`}
                            >
                              <option value="Pending">Pending</option>
                              <option value="Delivered">Delivered</option>
                            </select>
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
                      );
                    })}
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
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Public / Staff Notes (visible in main tracker UI)
                </label>
                <textarea
                  rows={2}
                  value={editingPkg.notes || ''}
                  onChange={(e) => setEditingPkg({ ...editingPkg, notes: e.target.value })}
                  className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-purple-900 mb-1">
                  Manager-Only Comment (hidden from regular user/staff views)
                </label>
                <textarea
                  rows={2}
                  value={editingPkg.manager_notes || ''}
                  onChange={(e) => setEditingPkg({ ...editingPkg, manager_notes: e.target.value })}
                  placeholder="Internal manager note..."
                  className="w-full p-2.5 border-2 border-purple-300 rounded-lg font-semibold text-sm bg-purple-50/40"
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

        {/* 3-Section Media Preview Modal: Arrival Pictures, Delivery Pictures, Signature */}
        {mediaModal && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => setMediaModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-gray-200 space-y-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-start border-b pb-3">
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900">{mediaModal.title}</h3>
                  <p className="text-sm font-semibold text-gray-600">{mediaModal.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaModal(null)}
                  className="px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 font-bold text-sm"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Column 1: Arrival Pictures */}
                <div className="border border-gray-200 rounded-xl p-4 bg-slate-50 space-y-3">
                  <h4 className="text-sm font-extrabold text-gray-900">
                    Arrival Pictures ({mediaModal.arrivalImageUrls.length})
                  </h4>
                  {mediaModal.arrivalImageUrls.length > 0 ? (
                    <div className="space-y-3">
                      {mediaModal.arrivalImageUrls.map((url, idx) => (
                        <div key={`${url}-${idx}`} className="border rounded-xl overflow-hidden bg-white p-2 space-y-1.5">
                          <a href={url} target="_blank" rel="noreferrer" className="block">
                            <img
                              src={url}
                              alt={`Arrival photo ${idx + 1}`}
                              className="w-full h-44 object-contain bg-white rounded"
                            />
                          </a>
                          <a
                            href={url}
                            download={`arrival-${idx + 1}.jpg`}
                            target="_blank"
                            rel="noreferrer"
                            className="block text-center text-xs font-bold text-blue-700 hover:underline"
                          >
                            Open / Download Photo {idx + 1}
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 font-semibold">No arrival photos.</p>
                  )}
                </div>

                {/* Column 2: Delivery Pictures */}
                <div className="border border-gray-200 rounded-xl p-4 bg-slate-50 space-y-3">
                  <h4 className="text-sm font-extrabold text-gray-900">
                    Delivery Pictures ({mediaModal.deliveryImageUrls.length})
                  </h4>
                  {mediaModal.deliveryImageUrls.length > 0 ? (
                    <div className="space-y-3">
                      {mediaModal.deliveryImageUrls.map((url, idx) => (
                        <div key={`${url}-${idx}`} className="border rounded-xl overflow-hidden bg-white p-2 space-y-1.5">
                          <a href={url} target="_blank" rel="noreferrer" className="block">
                            <img
                              src={url}
                              alt={`Delivery photo ${idx + 1}`}
                              className="w-full h-44 object-contain bg-white rounded"
                            />
                          </a>
                          <a
                            href={url}
                            download={`delivery-${idx + 1}.jpg`}
                            target="_blank"
                            rel="noreferrer"
                            className="block text-center text-xs font-bold text-blue-700 hover:underline"
                          >
                            Open / Download Photo {idx + 1}
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 font-semibold">No delivery photos.</p>
                  )}
                </div>

                {/* Column 3: Signature */}
                <div className="border border-gray-200 rounded-xl p-4 bg-slate-50 space-y-3">
                  <h4 className="text-sm font-extrabold text-gray-900">Signature</h4>
                  {mediaModal.signatureUrl ? (
                    <div className="border-2 border-dashed border-gray-300 rounded-xl p-3 bg-white space-y-2">
                      <div className="flex justify-center items-center min-h-40">
                        <img
                          src={mediaModal.signatureUrl}
                          alt="Recipient signature"
                          className="max-h-40 object-contain"
                        />
                      </div>
                      <a
                        href={mediaModal.signatureUrl}
                        download="signature.png"
                        target="_blank"
                        rel="noreferrer"
                        className="block text-center text-xs font-bold text-blue-700 hover:underline"
                      >
                        Open / Download Signature
                      </a>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 font-semibold">No signature recorded.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}