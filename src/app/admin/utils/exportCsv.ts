import type { AdminPackageRow } from '../types';

import {
  normalizeList,
  extractSignatureRaw,
  sanitizeFilePart,
  guessExtensionFromUrlOrMime,
  triggerSingleFileDownload,
  resolveSignedUrl,
  resolveSignatureSource,
} from './mediaUtils';

export async function exportToCsv(
  rows: AdminPackageRow[],
  filenamePrefix = 'mailroom-export'
) {
  const dateStamp = new Date().toISOString().slice(0, 10);

  const headers = [
    'Internal Tracking Number',
    'Carrier Tracking Number',
    'Status',
    'Unattended Mail',
    'Review Status',
    'Reviewed By',
    'Reviewed At',
    'Recipient Name',
    'Recipient Email',
    'Destination Building',
    'Destination Room',
    'Found Building',
    'Exact Found Location',
    'Stored Location',
    'Carrier',
    'Service Type',
    'Received At',
    'Received By',
    'Received By Position',
    'Delivered At',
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
        await resolveSignatureSource(rawSig);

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
          p.reviewed_at,
          p.recipient_name,
          p.recipient_email,
          p.building,
          p.room_number,
          p.found_building,
          p.found_location,
          p.stored_location,
          p.carrier,
          p.carrier_type,
          p.received_at,
          p.received_by,
          p.received_by_position,
          p.delivered_at,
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
}
