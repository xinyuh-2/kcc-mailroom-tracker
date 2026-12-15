import type { RecordRow } from '@/components/records/CustomRecords';
import { submissionSections } from '@/lib/submissionSections';
import { resolveMediaReference } from '@/lib/universalMedia';
import { loadRecordFields, groupRecordFields, attachmentPaths, formatValue, mediaTypes, type SavedField } from '@/lib/recordFields';

import type { AdminPackageRow } from '../types';
import { supabase } from '@/lib/supabase';

import {
  normalizeList,
  extractSignatureRaw,
  resolveSignedUrl,
  resolveSignatureSource,
  escapeHtml,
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

// Embed authorized custom images before printing; never export private signed URLs.
async function renderSavedField(field: Pick<SavedField, 'field_label' | 'field_type' | 'field_value'>): Promise<string> {
  const label = escapeHtml(field.field_label);
  let content = '';
  if (mediaTypes.has(field.field_type)) {
    const paths = attachmentPaths(field.field_value);
    const items = await Promise.all(paths.map(async (path, index) => {
      if (field.field_type === 'file') return `<div>Attachment ${index + 1}: ${escapeHtml(path.split(/[?#]/)[0].split('/').pop() || 'File')}</div>`;
      try {
        const resolved = await resolveMediaReference(path);
        const response = await fetch(resolved);
        if (!response.ok) throw new Error('Download failed');
        const blob = await response.blob();
        if (!['image/png','image/jpeg','image/webp','image/gif'].includes(blob.type)) throw new Error('Unsupported image');
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        return `<img class="${field.field_type === 'signature' ? 'sig' : 'thumb'}" src="${escapeHtml(url)}" alt="${label}" />`;
      } catch {
        return `<div class="muted">Image ${index + 1} unavailable — check attachment permissions.</div>`;
      }
    }));
    content = items.join('') || 'No attachment recorded';
  } else {
    content = escapeHtml(formatValue(field.field_value));
  }
  return `<div class="dynamic-field"><strong>${label}</strong><div>${content}</div></div>`;
}
async function renderSavedSections(p: AdminPackageRow): Promise<string> {
  const fields = await loadRecordFields({packageId:p.id, deliveryId:p.delivery_id, externalPickupId:p.external_pickup_id});
  const groups = groupRecordFields(fields);
  if (!groups.length) return '<p class="muted">No additional saved fields visible to this account.</p>';
  return (await Promise.all(groups.map(async group => `<section><div class="section-title">${escapeHtml(group.title)}</div>${(await Promise.all(group.fields.map(renderSavedField))).join('')}</section>`))).join('');
}

type FormReport = {
  related?: (packageId: string) => RecordRow[];
  standalone?: RecordRow[];
  order?: string[];
};

async function renderSubmission(row: RecordRow) {
  const sections = await Promise.all(submissionSections(row).map(async section => {
    const fields = await Promise.all(section.fields.map(field => renderSavedField({
      ...field, field_value: row.field_values[field.field_key],
    })));
    return `<section><div class="section-title">${escapeHtml(section.title)}</div>${fields.join('')}</section>`;
  }));
  return `<section class="submission">
    <div class="card-head"><strong>${escapeHtml(row.configuration_snapshot?.form_name || row.form_key)}</strong>
    <span class="badge">v${escapeHtml(row.configuration_version)}</span></div>
    <div class="muted">Submission ${escapeHtml(row.submission_id)} · ${escapeHtml(formatHst(row.submitted_at))} HST</div>
    ${sections.join('') || '<p>No saved fields.</p>'}
  </section>`;
}

export async function exportToPdf(
  rows: AdminPackageRow[],
  reportTitle = 'Mailroom Report',
  forms: FormReport = {}
) {
  const printWindow = window.open(
    '',
    '_blank',
    'width=1024,height=800'
  );

  if (!printWindow) {
    alert(
      'Pop-up blocked. Allow pop-ups for this site to export a PDF.'
    );
    return;
  }

  printWindow.document.write(
    '<html><head><title>Generating PDF...</title></head><body style="font-family:sans-serif;padding:24px;">Preparing mailroom PDF report with photos and signatures...</body></html>'
  );

  // Report statistics
  const unattendedRows = rows.filter(
    (p) =>
      p.is_unattended === true ||
      String(p.status) === 'Unattended'
  );

  const awaitingReviewCount = unattendedRows.filter(
    (p) =>
      (p.review_status || 'Awaiting Review') ===
      'Awaiting Review'
  ).length;

  const reviewedCount = unattendedRows.filter(
    (p) => p.review_status === 'Reviewed'
  ).length;

  const resolvedCount = unattendedRows.filter(
    (p) => p.review_status === 'Resolved'
  ).length;

  try {
    const standalone = forms.standalone ?? [];
    const total = rows.length + standalone.length;
    let cardsHtml = await Promise.all(
      rows.map(async (p) => {
        const rec = p as AdminPackageRow &
          Record<string, unknown>;

        const isUnattended =
          p.is_unattended === true ||
          String(p.status) === 'Unattended';

        const reviewStatus =
          p.review_status || 'Awaiting Review';

        const reviewClass =
          reviewStatus === 'Resolved'
            ? 'resolved'
            : reviewStatus === 'Reviewed'
              ? 'reviewed'
              : 'awaiting';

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

        const [arrivalUrls, deliveryUrls, sigUrl] =
          await Promise.all([
            Promise.all(rawArrival.map(resolveSignedUrl)),
            Promise.all(rawDelivery.map(resolveSignedUrl)),
            exportSignature(p, rawSig),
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

        const savedSections = await renderSavedSections(p);
        return `
          <div class="card ${isUnattended ? 'unattended-card' : ''}">

            <div class="card-head">
              <div>
                <div class="tracking-label">
                  Internal Tracking Number
                </div>

                <strong class="tracking-number">
                  ${escapeHtml(p.internal_tracking_number || 'Not assigned')}
                </strong>

                <span class="badge">
                  ${escapeHtml(p.status || 'Pending')}
                </span>

                ${
                  isUnattended
                    ? `<span class="badge unattended-badge">
                         Unattended Mail
                       </span>`
                    : ''
                }

                <div class="muted tracking-original">
                  Carrier Tracking #:
                  ${escapeHtml(p.tracking_number || 'Unknown')}
                </div>
              </div>

              <div class="muted">
                ${escapeHtml(p.carrier || 'Unknown')}
                ${
                  p.carrier_type
                    ? `(${escapeHtml(p.carrier_type)})`
                    : ''
                }
              </div>
            </div>

            <div class="section-title">
              Package Information
            </div>

            <div class="meta">

              <div>
                <strong>Recipient:</strong>
                ${escapeHtml(p.recipient_name || 'Unknown')}
              </div>

              <div>
                <strong>Recipient Email:</strong>
                ${escapeHtml(p.recipient_email || 'Unknown')}
              </div>

              <div>
                <strong>Destination Building:</strong>
                ${escapeHtml(p.building || '—')}
              </div>

              <div>
                <strong>Destination Room:</strong>
                ${escapeHtml(p.room_number || '—')}
              </div>

              <div><strong>Original Received / Reported At (HST):</strong>
                ${escapeHtml(formatHst(p.received_at) || '—')}</div>
              <div><strong>Intake Date &amp; Time (HST):</strong>
                ${escapeHtml(intakeTime(p) || '—')}</div>
              <div><strong>Received By:</strong> ${escapeHtml(p.received_by || '—')}
                ${p.received_by_position ? `<div class="muted">${escapeHtml(p.received_by_position)}</div>` : ''}</div>
              <div><strong>Release Date &amp; Time (HST):</strong>
                ${escapeHtml(p.status === 'Delivered' ? formatHst(p.delivered_at) || '—' : '—')}</div>
              <div><strong>Release Method:</strong>
                ${escapeHtml(p.status === 'Delivered' ? p.release_method || '—' : '—')}</div>
              <div><strong>Delivered By:</strong> ${escapeHtml(p.delivered_by || '—')}
                ${p.delivered_by_position ? `<div class="muted">${escapeHtml(p.delivered_by_position)}</div>` : ''}</div>

              <div>
                <strong>Picked Up By:</strong>
                ${escapeHtml(p.picked_up_by || '—')}
              </div>

            </div>

            ${
              isUnattended
                ? `
                  <div class="discovery-section">

                    <div class="section-title">
                      Security Discovery Information
                    </div>

                    <div class="meta">

                      <div>
                        <strong>Building Found:</strong>
                        ${escapeHtml(p.found_building || '—')}
                      </div>

                      <div>
                        <strong>Exact Found Location:</strong>
                        ${escapeHtml(p.found_location || '—')}
                      </div>

                      <div>
                        <strong>Stored Location:</strong>
                        ${escapeHtml(p.stored_location || '—')}
                      </div>

                      <div>
                        <strong>Reporting Guard:</strong>
                        ${escapeHtml(p.received_by || '—')}
                      </div>

                    </div>

                  </div>

                  <div class="review-section">

                    <div class="section-title">
                      Mailroom Review Information
                    </div>

                    <div class="meta">

                      <div>
                        <strong>Review Status:</strong>

                        <span class="badge ${reviewClass}">
                          ${escapeHtml(reviewStatus)}
                        </span>
                      </div>

                      <div>
                        <strong>Reviewed By:</strong>
                        ${escapeHtml(p.reviewed_by || '—')}
                      </div>

                      <div>
                        <strong>Reviewed At (HST):</strong>
                        ${
                          p.reviewed_at
                            ? escapeHtml(
                                formatHst(p.reviewed_at)
                              )
                            : '—'
                        }
                      </div>

                    </div>

                  </div>
                `
                : ''
            }

            ${
              p.notes
                ? `<div class="note">
                     <strong>
                       ${isUnattended ? 'Security Report Notes:' : 'Public Note:'}
                     </strong>
                     ${escapeHtml(p.notes)}
                   </div>`
                : ''
            }

            ${
              p.manager_notes
                ? `<div class="mgr-note">
                     <strong>Manager-Only Comment:</strong>
                     ${escapeHtml(p.manager_notes)}
                   </div>`
                : ''
            }

            <div class="media-grid">

              <div>
                <div class="media-title">
                  ${isUnattended ? 'Discovery Photos' : 'Arrival Photos'}
                  (${arrivalUrls.filter(Boolean).length})
                </div>

                <div class="thumbs">
                  ${
                    arrivalImgs ||
                    '<span class="muted">None</span>'
                  }
                </div>
              </div>

              <div>
                <div class="media-title">
                  Delivery Photos
                  (${deliveryUrls.filter(Boolean).length})
                </div>

                <div class="thumbs">
                  ${
                    deliveryImgs ||
                    '<span class="muted">None</span>'
                  }
                </div>
              </div>

              <div>
                <div class="media-title">
                  Recipient Signature
                </div>

                <div class="thumbs">
                  ${sigImg}
                </div>
              </div>

            </div>

            ${savedSections}
            ${(await Promise.all((forms.related?.(p.id) ?? []).map(renderSubmission))).join('')}
          </div>
        `;
      })
    );

    for (const row of standalone) {
      cardsHtml.push(`<div class="card">${await renderSubmission(row)}</div>`);
    }
    if (forms.order) {
      const keys = [...rows.map(p=>'pkg:'+p.id), ...standalone.map(r=>'form:'+r.submission_id)];
      const byId = new Map(keys.map((id,i)=>[id,cardsHtml[i]]));
      // A linked form already rendered inside its package has no separate card.
      cardsHtml = forms.order.flatMap(id=>byId.get(id) ?? []);
    }
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />

          <title>${escapeHtml(reportTitle)}</title>

          <style>
            * {
              box-sizing: border-box;
            }

            body {
              font-family: -apple-system, BlinkMacSystemFont, sans-serif;
              color: #111827;
              margin: 24px;
              overflow-wrap: anywhere;
            }

            h1 {
              font-size: 24px;
              margin: 0 0 4px;
            }

            .sub {
              font-size: 12px;
              color: #4b5563;
              margin-bottom: 14px;
            }

            .confidential {
              font-size: 11px;
              color: #991b1b;
              font-weight: 700;
              margin-bottom: 16px;
            }

            .summary-grid {
              display: grid;
              grid-template-columns: repeat(5, 1fr);
              gap: 8px;
              margin-bottom: 20px;
            }

            .summary-card {
              border: 1px solid #d1d5db;
              border-radius: 8px;
              padding: 10px;
            }

            .summary-label {
              font-size: 10px;
              font-weight: 700;
              color: #4b5563;
            }

            .summary-number {
              font-size: 24px;
              font-weight: 800;
              margin-top: 4px;
            }

            .card {
              border: 1px solid #d1d5db;
              border-radius: 10px;
              padding: 14px;
              margin-bottom: 16px;
              page-break-inside: auto;
              break-inside: auto;
            }

            .submission { margin-top: 16px; }
            .submission .card-head, .section-title { break-after: avoid; }
            .dynamic-field { padding: 8px 0; white-space: pre-wrap; overflow-wrap: anywhere; break-inside: avoid; }
            .section-title { break-after: avoid; }
            .unattended-card {
              border-left: 4px solid #d97706;
            }

            .card-head {
              display: flex;
              justify-content: space-between;
              align-items: center;
              gap: 12px;
              border-bottom: 1px solid #e5e7eb;
              padding-bottom: 10px;
              margin-bottom: 10px;
            }

            .tracking-label {
              font-size: 10px;
              font-weight: 700;
              color: #6b7280;
              text-transform: uppercase;
            }

            .tracking-number {
              display: inline-block;
              font-size: 17px;
              color: #1e40af;
              margin-top: 3px;
            }

            .tracking-original {
              margin-top: 5px;
            }

            .badge {
              display: inline-block;
              font-size: 10px;
              font-weight: 700;
              padding: 3px 8px;
              border-radius: 999px;
              background: #e5e7eb;
              margin-left: 4px;
              margin-top: 3px;
            }

            .unattended-badge,
            .awaiting {
              background: #fef3c7;
              color: #92400e;
            }

            .reviewed {
              background: #dbeafe;
              color: #1e40af;
            }

            .resolved {
              background: #dcfce7;
              color: #166534;
            }

            .section-title {
              font-size: 12px;
              font-weight: 800;
              margin-bottom: 8px;
              color: #1f2937;
            }

            .meta {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 6px 16px;
              font-size: 12px;
              margin-bottom: 8px;
            }

            .discovery-section {
              background: #fffbeb;
              border: 1px solid #fde68a;
              border-radius: 6px;
              padding: 10px;
              margin-bottom: 10px;
            }

            .review-section {
              background: #f8fafc;
              border: 1px solid #cbd5e1;
              border-radius: 6px;
              padding: 10px;
              margin-bottom: 10px;
            }

            .note {
              font-size: 12px;
              background: #fffbeb;
              border: 1px solid #fde68a;
              padding: 8px 10px;
              border-radius: 6px;
              margin-bottom: 6px;
              white-space: pre-wrap;
            }

            .mgr-note {
              font-size: 12px;
              background: #f5f3ff;
              border: 1px solid #ddd6fe;
              padding: 8px 10px;
              border-radius: 6px;
              margin-bottom: 10px;
              white-space: pre-wrap;
            }

            .media-grid {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 12px;
              margin-top: 12px;
            }

            .media-title {
              font-size: 11px;
              font-weight: 700;
              margin-bottom: 6px;
              color: #374151;
            }

            .thumbs {
              display: flex;
              flex-wrap: wrap;
              gap: 8px;
              align-items: center;
              min-height: 60px;
            }

            .thumb {
              width: 110px;
              height: 90px;
              object-fit: contain;
              border: 1px solid #e5e7eb;
              border-radius: 6px;
              background: #f9fafb;
            }

            .sig {
              max-width: 160px;
              max-height: 80px;
              object-fit: contain;
              border: 1px dashed #9ca3af;
              border-radius: 6px;
              padding: 4px;
              background: #fff;
            }

            .muted {
              color: #6b7280;
              font-size: 12px;
            }

            .footer {
              margin-top: 20px;
              padding-top: 10px;
              border-top: 1px solid #e5e7eb;
              font-size: 10px;
              color: #6b7280;
              text-align: center;
            }

            @page {
              size: letter;
              margin: 0.5in;
            }

            @media print {
              body {
                margin: 0;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }

              button {
                display: none;
              }
            }
          </style>
        </head>

        <body>

          <h1>${escapeHtml(reportTitle)}</h1>

          <div class="sub">
            Generated ${escapeHtml(formatHst(new Date().toISOString()) + ' HST')}
            • ${total} record(s)
          </div>

          <div class="confidential">
            CONFIDENTIAL — AUTHORIZED MAILROOM PERSONNEL ONLY
          </div>

          ${rows.length ? `<div class="summary-grid">

            <div class="summary-card">
              <div class="summary-label">
                Total Records
              </div>
              <div class="summary-number">
                ${total}
              </div>
            </div>

            <div class="summary-card">
              <div class="summary-label">
                Unattended Mail
              </div>
              <div class="summary-number">
                ${unattendedRows.length}
              </div>
            </div>

            <div class="summary-card">
              <div class="summary-label">
                Awaiting Review
              </div>
              <div class="summary-number" style="color:#d97706">
                ${awaitingReviewCount}
              </div>
            </div>

            <div class="summary-card">
              <div class="summary-label">
                Reviewed
              </div>
              <div class="summary-number" style="color:#2563eb">
                ${reviewedCount}
              </div>
            </div>

            <div class="summary-card">
              <div class="summary-label">
                Resolved
              </div>
              <div class="summary-number" style="color:#16a34a">
                ${resolvedCount}
              </div>
            </div>

          </div>` : ''}

          ${
            cardsHtml.length > 0
              ? cardsHtml.join('')
              : '<p class="muted">No package records to display.</p>'
          }

          <div class="footer">
            Mailroom Management System • Confidential Internal Report
          </div>

          <script>
            window.onload = async function () {
              const images = Array.from(document.images);

              await Promise.race([
                Promise.all(
                  images.map(function (img) {
                    if (img.complete) {
                      return Promise.resolve();
                    }

                    return new Promise(function (resolve) {
                      img.addEventListener('load', resolve, {
                        once: true
                      });

                      img.addEventListener('error', resolve, {
                        once: true
                      });
                    });
                  })
                ),

                new Promise(function (resolve) {
                  setTimeout(resolve, 10000);
                })
              ]);

              const failedImages = images.filter(function (img) {
                return !img.complete || img.naturalWidth === 0;
              });

              if (failedImages.length > 0) {
                alert(
                  failedImages.length +
                  ' image(s) could not be loaded. Check the report before saving.'
                );
              }

              setTimeout(function () {
                window.print();
              }, 500);
            };
          </script>

        </body>
      </html>
    `;

    if (printWindow.closed) {
      return;
    }

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();

  } catch (error) {
    console.error('PDF export failed:', error);

    if (!printWindow.closed) {
      printWindow.close();
    }

    alert(
      'Failed to generate the PDF report. Please try again.'
    );
  }
}
