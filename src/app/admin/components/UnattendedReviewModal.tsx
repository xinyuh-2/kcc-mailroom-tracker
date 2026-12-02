'use client';

import type {
  AdminPackageRow,
  ReviewStatus,
} from '../types';

interface UnattendedReviewModalProps {
  editingPkg: AdminPackageRow | null;
  setEditingPkg: (pkg: AdminPackageRow | null) => void;
  saving: boolean;
  onSave: () => void | Promise<void>;
}

const CARRIERS = [
  'Unknown',
  'Amazon',
  'USPS',
  'UPS',
  'FedEx',
  'DHL',
  'OnTrac/Lasership',
  'Internal Campus',
  'Other',
];

const REVIEW_STATUSES: ReviewStatus[] = [
  'Awaiting Review',
  'Reviewed',
  'Resolved',
];

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500';

const LABEL_CLASS =
  'block text-sm font-semibold text-gray-700';

export default function UnattendedReviewModal({
  editingPkg,
  setEditingPkg,
  saving,
  onSave,
}: UnattendedReviewModalProps) {
  if (!editingPkg) return null;

  const pkg = editingPkg;

  function updateField<K extends keyof AdminPackageRow>(
    field: K,
    value: AdminPackageRow[K]
  ) {
    setEditingPkg({
      ...pkg,
      [field]: value,
    });
  }

  const reviewStatus =
    pkg.review_status || 'Awaiting Review';

  const requiresReviewer =
    reviewStatus === 'Reviewed' ||
    reviewStatus === 'Resolved';

  const canSave =
    !requiresReviewer ||
    Boolean(pkg.reviewed_by?.trim());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unattended-review-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white text-gray-900 shadow-2xl"
      >
        {/* Modal header */}
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5">
          <div>
            <h2
              id="unattended-review-title"
              className="text-xl font-extrabold"
            >
              Review Unattended Mail
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Verify and update the package information.
            </p>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => setEditingPkg(null)}
            aria-label="Close review window"
            className="rounded-lg px-3 py-1 text-2xl text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {/* Scrollable content */}
        <div className="space-y-6 overflow-y-auto px-6 py-5">

          {/* Original report information */}
          <section className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <h3 className="mb-4 text-sm font-extrabold uppercase tracking-wide text-gray-600">
              Original Report
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-gray-500">
                  Internal Tracking Number
                </p>

                <p className="mt-1 break-all text-xl font-extrabold">
                  {pkg.internal_tracking_number ||
                    'Not assigned'}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-500">
                  Reported By
                </p>

                <p className="mt-1 font-bold">
                  {pkg.received_by || 'Unknown'}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-500">
                  Reported At
                </p>

                <p className="mt-1 text-sm font-medium">
                  {pkg.received_at
                    ? new Date(pkg.received_at).toLocaleString(
                        'en-US',
                        {
                          timeZone: 'Pacific/Honolulu',
                        }
                      )
                    : '—'}
                </p>
              </div>
            </div>
          </section>

          {/* Carrier information */}
          <section>
            <h3 className="mb-3 text-base font-extrabold">
              Package Information
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={LABEL_CLASS}>
                Carrier

                <select
                  value={pkg.carrier || 'Unknown'}
                  onChange={(e) =>
                    updateField('carrier', e.target.value)
                  }
                  className={INPUT_CLASS}
                >
                  {pkg.carrier &&
                    !CARRIERS.includes(pkg.carrier) && (
                      <option value={pkg.carrier}>
                        {pkg.carrier}
                      </option>
                    )}

                  {CARRIERS.map((carrier) => (
                    <option key={carrier} value={carrier}>
                      {carrier}
                    </option>
                  ))}
                </select>
              </label>

              <label className={LABEL_CLASS}>
                Carrier Service Type

                <input
                  value={pkg.carrier_type || ''}
                  onChange={(e) =>
                    updateField(
                      'carrier_type',
                      e.target.value
                    )
                  }
                  placeholder="Ground, Priority Mail, Express..."
                  className={INPUT_CLASS}
                />
              </label>

              <label className={`${LABEL_CLASS} sm:col-span-2`}>
                Original Carrier Tracking Number

                <input
                  value={pkg.tracking_number || ''}
                  onChange={(e) =>
                    updateField(
                      'tracking_number',
                      e.target.value
                    )
                  }
                  placeholder="Enter carrier tracking number"
                  className={INPUT_CLASS}
                />
              </label>
            </div>
          </section>

          {/* Discovery information */}
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h3 className="mb-4 font-extrabold text-amber-900">
              Discovery Information
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={LABEL_CLASS}>
                Building Found

                <input
                  value={pkg.found_building || ''}
                  onChange={(e) =>
                    updateField(
                      'found_building',
                      e.target.value
                    )
                  }
                  placeholder="Building where mail was found"
                  className={INPUT_CLASS}
                />
              </label>

              <label className={LABEL_CLASS}>
                Exact Location Found

                <input
                  value={pkg.found_location || ''}
                  onChange={(e) =>
                    updateField(
                      'found_location',
                      e.target.value
                    )
                  }
                  placeholder="Outside Room 205, hallway..."
                  className={INPUT_CLASS}
                />
              </label>

              <label className={`${LABEL_CLASS} sm:col-span-2`}>
                Current Storage Location

                <input
                  value={pkg.stored_location || ''}
                  onChange={(e) =>
                    updateField(
                      'stored_location',
                      e.target.value
                    )
                  }
                  placeholder="Mailroom shelf, security office..."
                  className={INPUT_CLASS}
                />
              </label>
            </div>
          </section>

          {/* Recipient information */}
          <section>
            <h3 className="mb-3 text-base font-extrabold">
              Recipient Information
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={LABEL_CLASS}>
                Recipient Name

                <input
                  value={pkg.recipient_name || ''}
                  onChange={(e) =>
                    updateField(
                      'recipient_name',
                      e.target.value
                    )
                  }
                  placeholder="Unknown recipient"
                  className={INPUT_CLASS}
                />
              </label>

              <label className={LABEL_CLASS}>
                Recipient Email

                <input
                  type="email"
                  value={pkg.recipient_email || ''}
                  onChange={(e) =>
                    updateField(
                      'recipient_email',
                      e.target.value
                    )
                  }
                  placeholder="recipient@hawaii.edu"
                  className={INPUT_CLASS}
                />
              </label>

              <label className={LABEL_CLASS}>
                Destination Building

                <input
                  value={pkg.building || ''}
                  onChange={(e) =>
                    updateField('building', e.target.value)
                  }
                  placeholder="Intended destination"
                  className={INPUT_CLASS}
                />
              </label>

              <label className={LABEL_CLASS}>
                Destination Room

                <input
                  value={pkg.room_number || ''}
                  onChange={(e) =>
                    updateField(
                      'room_number',
                      e.target.value
                    )
                  }
                  placeholder="Room number"
                  className={INPUT_CLASS}
                />
              </label>
            </div>
          </section>

          {/* Notes */}
          <section className="space-y-4">
            <h3 className="text-base font-extrabold">
              Notes
            </h3>

            <div>
              <p className={LABEL_CLASS}>
                Original Security Notes
              </p>

              <div className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
                {pkg.notes || 'No security notes provided.'}
              </div>
            </div>

            <label className={LABEL_CLASS}>
              Manager Notes

              <textarea
                value={pkg.manager_notes || ''}
                onChange={(e) =>
                  updateField(
                    'manager_notes',
                    e.target.value
                  )
                }
                rows={4}
                placeholder="Document findings, actions taken, or additional information..."
                className={INPUT_CLASS}
              />
            </label>
          </section>

          {/* Review workflow */}
          <section className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <h3 className="mb-4 font-extrabold text-blue-900">
              Review Decision
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={LABEL_CLASS}>
                Review Status

                <select
                  value={reviewStatus}
                  onChange={(e) =>
                    updateField(
                      'review_status',
                      e.target.value as ReviewStatus
                    )
                  }
                  className={INPUT_CLASS}
                >
                  {REVIEW_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>

              <label className={LABEL_CLASS}>
                Reviewed By {requiresReviewer && '*'}

                <input
                  value={pkg.reviewed_by || ''}
                  onChange={(e) =>
                    updateField(
                      'reviewed_by',
                      e.target.value
                    )
                  }
                  placeholder="Enter staff name"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <p className="mt-3 text-xs text-blue-800">
              {reviewStatus === 'Awaiting Review'
                ? 'This report still requires staff verification.'
                : reviewStatus === 'Reviewed'
                  ? 'The package information has been verified.'
                  : 'The unattended mail issue has been handled.'}
            </p>

            {pkg.reviewed_at && (
              <p className="mt-2 text-xs text-gray-600">
                Last reviewed:{' '}
                {new Date(pkg.reviewed_at).toLocaleString(
                  'en-US',
                  {
                    timeZone: 'Pacific/Honolulu',
                  }
                )}
              </p>
            )}

            {!canSave && (
              <p className="mt-3 text-sm font-semibold text-red-600">
                Please enter the reviewing staff member's name.
              </p>
            )}
          </section>
        </div>

        {/* Modal footer */}
        <div className="flex items-center justify-end gap-3 border-t border-gray-200 bg-gray-50 px-6 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={() => setEditingPkg(null)}
            className="rounded-lg border border-gray-300 bg-white px-5 py-3 text-sm font-bold hover:bg-gray-100 disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={saving || !canSave}
            onClick={() => void onSave()}
            className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Review'}
          </button>
        </div>
      </div>
    </div>
  );
}
