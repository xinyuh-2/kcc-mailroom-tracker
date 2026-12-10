import { loadRecordFields, formatValue, type SavedField } from '@/lib/recordFields';
import { resolveMediaReference } from '@/lib/universalMedia';
import type { AdminPackageRow } from '../types';
import { supabase } from '@/lib/supabase';

import {
  normalizeList,
  extractSignatureRaw,
  sanitizeFilePart,
  guessExtensionFromUrlOrMime,
  triggerSingleFileDownload,
  resolveSignedUrl,
  resolveSignatureSource,
} from './mediaUtils';


// Use campus time regardless of the browser's time zone.
function formatHst(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    timeZone: 'Pacific/Honolulu', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: 'numeric', minute: '2-digit', second: '2-digit',
    hour12: true,
  });
}

function intakeTime(p: AdminPackageRow): string {
  return formatHst(p.intake_completed_at ||
    (p.is_unattended || String(p.status) === 'Unattended' ? null : p.received_at));
}

async function exportSignature(p: AdminPackageRow, raw: ReturnType<typeof extractSignatureRaw>): Promise<string> {
  if (!p.external_pickup_id) return (await resolveSignatureSource(raw)) || '';
  const { data, error } = await supabase.from('external_pickups')
    .select('signature_url').eq('id', p.external_pickup_id).maybeSingle();
  if (error) throw new Error('Pickup signature lookup failed: ' + error.message);
  if (!data?.signature_url) return '';
  const url = await resolveMediaReference(data.signature_url, 'external-pickup-signatures');
  const response = await fetch(url);
  if (!response.ok) throw new Error('Pickup signature download failed');
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Pickup signature read failed'));
    reader.readAsDataURL(blob);
  });
}

export async function exportToCsv(
  rows: AdminPackageRow[],
  filenamePrefix = 'mailroom-export'
) {
  const dateStamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Honolulu', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  const headers = [
    'Internal Tracking Number',
    'Carrier Tracking Number',
    'Status',
    'Unattended Mail',
    'Review Status',
    'Reviewed By',
    'Reviewed At (HST)',
    'Recipient Name',
    'Recipient Email',
    'Destination Building',
    'Destination Room',
    'Found Building',
    'Exact Found Location',
    'Stored Location',
    'Carrier',
    'Service Type',
    'Original Received / Reported At (HST)',
    'Intake Date & Time (HST)',
    'Received By',
    'Received By Position',
    'Release Date & Time (HST)',
    'Release Method',
    'Delivered By',
    'Delivered By Position',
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

  // Escape CSV values and prevent spreadsheet formula injection
  const escapeCsv = (val: unknown) => {
    let str = val == null ? '' : String(val);

    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(str)) {
      str = "'" + str;
    }

    return `"${str.replace(/"/g, '""')}"`;
  };

  const filesToDownload: {
    url: string;
    filename: string;
  }[] = [];

  try {
  const savedByPackage = new Map<string, SavedField[]>();
  const dynamicHeaders = new Set<string>();
  const columnKey = (f: SavedField) => `${f.form_key} / v${f.configuration_version} / ${f.section_name} / ${f.field_label} [${f.field_key}]`;
  for (const p of rows) {
    const fields = await loadRecordFields({packageId: p.id, deliveryId: p.delivery_id, externalPickupId: p.external_pickup_id});
    savedByPackage.set(p.id, fields);
    for (const f of fields) dynamicHeaders.add(columnKey(f));
  }
  const dynamicColumns = [...dynamicHeaders];
  headers.push(...dynamicColumns);
  const enrichedRows = await Promise.all(
    rows.map(async (p) => {
      const rec = p as AdminPackageRow &
        Record<string, unknown>;

      const isUnattended =
        p.is_unattended === true ||
        String(p.status) === 'Unattended';

      const reviewStatus = isUnattended
        ? p.review_status || 'Awaiting Review'
        : '';

      // Prefer internal tracking numbers for attachment names
      const tag = sanitizeFilePart(
        p.internal_tracking_number ||
        p.tracking_number ||
        String(p.id)
      );

      const rawArrival = Array.from(
        new Set([
          ...normalizeList(rec.photo_urls),
          ...normalizeList(p.photo_url),
        ])
      );

      const rawDelivery = Array.from(
        new Set([
          ...normalizeList(rec.delivery_photo_urls),
          ...normalizeList(p.delivery_photo_url),
        ])
      );

      const rawSig = extractSignatureRaw(rec);

      const resolvedArrival = (
        await Promise.all(
          rawArrival.map(resolveSignedUrl)
        )
      ).filter(Boolean);

      const resolvedDelivery = (
        await Promise.all(
          rawDelivery.map(resolveSignedUrl)
        )
      ).filter(Boolean);

      const resolvedSig =
        await exportSignature(p, rawSig);

      const arrivalNames = resolvedArrival.map((u, idx) => {
        const ext = guessExtensionFromUrlOrMime(u);
        const name = `${tag}-arrival-${idx + 1}.${ext}`;

        filesToDownload.push({
          url: u,
          filename: name,
        });

        return name;
      });

      const deliveryNames = resolvedDelivery.map((u, idx) => {
        const ext = guessExtensionFromUrlOrMime(u);
        const name = `${tag}-delivery-${idx + 1}.${ext}`;

        filesToDownload.push({
          url: u,
          filename: name,
        });

        return name;
      });

      let sigFileName = '';

      if (resolvedSig) {
        const ext = guessExtensionFromUrlOrMime(
          resolvedSig,
          'image/png'
        );

        sigFileName = `${tag}-signature.${ext}`;

        filesToDownload.push({
          url: resolvedSig,
          filename: sigFileName,
        });
      }

      return {
        p,
        isUnattended,
        reviewStatus,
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
    headers.map(escapeCsv).join(','),

    ...enrichedRows.map(
      ({
        p,
        isUnattended,
        reviewStatus,
        resolvedSig,
        arrivalNames,
        deliveryNames,
        sigFileName,
        resolvedArrival,
        resolvedDelivery,
      }) =>
        [
          p.internal_tracking_number,
          p.tracking_number,
          p.status,
          isUnattended ? 'Yes' : 'No',
          reviewStatus,
          p.reviewed_by,
          formatHst(p.reviewed_at),
          p.recipient_name,
          p.recipient_email,
          p.building,
          p.room_number,
          p.found_building,
          p.found_location,
          p.stored_location,
          p.carrier,
          p.carrier_type,
          formatHst(p.received_at),
          intakeTime(p),
          p.received_by,
          p.received_by_position,
          p.status === 'Delivered' ? formatHst(p.delivered_at) : '',
          p.status === 'Delivered' ? p.release_method : '',
          p.delivered_by,
          p.delivered_by_position,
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
          ...dynamicColumns.map(column => (savedByPackage.get(p.id) ?? [])
            .filter(f => columnKey(f) === column).map(f => formatValue(f.field_value)).join(' | ')),
        ]
          .map(escapeCsv)
          .join(',')
    ),
  ];

  // UTF-8 BOM improves compatibility with Microsoft Excel
  const csvBlob = new Blob(
    ['\uFEFF', lines.join('\r\n')],
    { type: 'text/csv;charset=utf-8;' }
  );

  const csvUrl = URL.createObjectURL(csvBlob);
  const csvLink = document.createElement('a');

  csvLink.href = csvUrl;
  csvLink.download = `${filenamePrefix}-${dateStamp}.csv`;

  document.body.appendChild(csvLink);
  csvLink.click();
  csvLink.remove();

  setTimeout(() => URL.revokeObjectURL(csvUrl), 1500);

  // Download associated photos and signatures
  for (const item of filesToDownload) {
    await triggerSingleFileDownload(
      item.url,
      item.filename
    );

    await new Promise((resolve) =>
      setTimeout(resolve, 200)
    );
  }
  } catch (error) {
    console.error('CSV export failed:', error);
    alert('CSV export failed or was interrupted. Check permissions and downloaded files before retrying.');
  }
}
