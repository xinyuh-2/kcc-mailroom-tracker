'use client';

import type {
  AdminPackageRow,
  PackageStatus,
} from '../types';

function formatDateTime(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Pacific/Honolulu', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}

interface PackageTableProps {
  loading: boolean;
  filteredPackages: AdminPackageRow[];
  selectedIds: string[];
  allFilteredSelected: boolean;
  updatingRowId: string | null;

  toggleRowSelection: (id: string) => void;
  toggleSelectAllFiltered: () => void;

  handleQuickStatusChange: (
    pkg: AdminPackageRow,
    nextStatus: PackageStatus
  ) => Promise<void>;

  openPackageMedia: (
    pkg: AdminPackageRow
  ) => Promise<void>;

  setEditingPkg: (
    pkg: AdminPackageRow | null
  ) => void;

  setReviewingPkg: (
    pkg: AdminPackageRow | null
  ) => void;

  handleDeletePackage: (
    pkg: AdminPackageRow
  ) => Promise<void>;
}

export default function PackageTable({
  loading,
  filteredPackages,
  selectedIds,
  allFilteredSelected,
  updatingRowId,
  toggleRowSelection,
  toggleSelectAllFiltered,
  handleQuickStatusChange,
  openPackageMedia,
  setEditingPkg,
  setReviewingPkg,
  handleDeletePackage,
}: PackageTableProps) {

  // Loading State
  if (loading) {
    return (
      <p className="text-sm font-semibold text-gray-600 py-6">
        Loading records...
      </p>
    );
  }

  // Empty State
  if (filteredPackages.length === 0) {
    return (
      <p className="text-sm font-semibold text-gray-600 py-6">
        No matching package records.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-sm">

        {/* Table Header */}
        <thead>
          <tr className="border-b-2 border-gray-200 text-gray-700">

            <th className="py-2.5 px-2">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleSelectAllFiltered}
                aria-label="Select all filtered rows"
              />
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Internal Tracking #
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Company Tracking #
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Addressee
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Destination
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Found Location
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Intake / Received (HST)
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Released (HST)
            </th>
            <th className="py-2.5 px-2 font-extrabold">
              Release Method
            </th>
            <th className="py-2.5 px-2 font-extrabold">
              Delivered By
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Picked Up By
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Status
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Review Status
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Actions
            </th>

          </tr>
        </thead>

        {/* Table Body */}
        <tbody className="divide-y divide-gray-200">

          {filteredPackages.map((pkg) => {
            const idStr = String(pkg.id);
            const isChecked = selectedIds.includes(idStr);

            const isUnattended =
              pkg.is_unattended === true ||
              String(pkg.status) === 'Unattended';

            const reviewStatus =
              pkg.review_status || 'Awaiting Review';

            const reviewClass =
              reviewStatus === 'Resolved'
                ? 'bg-green-100 text-green-800'
                : reviewStatus === 'Reviewed'
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-amber-100 text-amber-800';

            return (
              <tr
                key={idStr}
                className={
                  isUnattended &&
                  reviewStatus === 'Awaiting Review'
                    ? 'bg-amber-50/50 hover:bg-amber-50'
                    : 'hover:bg-slate-50'
                }
              >

                {/* Row Selection */}
                <td className="py-2.5 px-2">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() =>
                      toggleRowSelection(idStr)
                    }
                    aria-label={`Select ${
                      pkg.internal_tracking_number ||
                      pkg.tracking_number ||
                      idStr
                    }`}
                  />
                </td>

                {/* Internal Tracking Number */}
                <td className="py-2.5 px-2">
                  <div className="font-extrabold text-blue-800 whitespace-nowrap">
                    {pkg.internal_tracking_number || '—'}
                  </div>

                  {isUnattended && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Unattended Mail
                    </span>
                  )}
                </td>

                {/* Carrier Tracking Number */}
                <td className="py-2.5 px-2">
                  <div className="font-bold text-gray-900 break-all">
                    {pkg.tracking_number || '—'}
                  </div>

                  <div className="text-xs text-gray-500">
                    {pkg.carrier || 'Unknown'}
                  </div>

                  {pkg.notes && (
                    <div
                      title={pkg.notes}
                      className="text-xs font-normal text-gray-500 max-w-xs truncate"
                    >
                      {pkg.notes}
                    </div>
                  )}
                </td>

                {/* Recipient Information */}
                <td className="py-2.5 px-2">
                  <div className="font-bold text-gray-900">
                    {pkg.recipient_name || 'Unknown'}
                  </div>

                  <div className="text-xs text-gray-500">
                    {pkg.recipient_email || '—'}
                  </div>
                </td>

                {/* Intended Destination */}
                <td className="py-2.5 px-2">
                  <div className="font-semibold">
                    {pkg.building || '—'}
                  </div>

                  {pkg.room_number && (
                    <div className="text-xs text-gray-500">
                      Room: {pkg.room_number}
                    </div>
                  )}
                </td>

                {/* Found Location */}
                <td className="py-2.5 px-2">
                  {isUnattended ? (
                    <div className="min-w-[140px]">

                      <div className="font-bold text-gray-900">
                        {pkg.found_building || '—'}
                      </div>

                      <div className="text-xs text-gray-600">
                        {pkg.found_location || '—'}
                      </div>

                      {pkg.stored_location && (
                        <div className="mt-1 text-xs font-semibold text-teal-700">
                          Stored: {pkg.stored_location}
                        </div>
                      )}

                    </div>
                  ) : (
                    <span className="text-gray-400">
                      —
                    </span>
                  )}
                </td>

                {/* Received Information */}
                <td className="py-2.5 px-2 text-xs">
                  <div>
                    {formatDateTime(pkg.intake_completed_at || pkg.received_at)}
                    {isUnattended && !pkg.intake_completed_at && <div className="text-gray-500">Report / received time</div>}
                  </div>

                  <div className="text-gray-500 font-semibold">
                    {pkg.received_by || '—'}
                  </div>
                  {pkg.received_by_position && (
                    <div className="text-xs text-gray-500">
                      {pkg.received_by_position}
                    </div>
                  )}
                </td>

                <td className="py-2.5 px-2 text-xs whitespace-nowrap">
                  {formatDateTime(pkg.delivered_at)}
                </td>
                <td className="py-2.5 px-2 text-xs font-semibold">
                  {pkg.release_method || (pkg.external_pickup_id ? 'External Pickup' : pkg.delivery_id ? 'Internal Delivery' : '—')}
                </td>
                {/* Delivering Staff */}
                <td className="py-2.5 px-2 text-xs">
                  <div className="font-semibold text-gray-900">
                    {pkg.delivered_by || '—'}
                  </div>
                  {pkg.delivered_by_position && (
                    <div className="text-xs text-gray-500">
                      {pkg.delivered_by_position}
                    </div>
                  )}
                </td>

                {/* Picked Up By */}
                <td className="py-2.5 px-2 font-semibold text-gray-900">
                  {pkg.picked_up_by || '—'}
                </td>

                {/* Package Status */}
                <td className="py-2.5 px-2">
                  <select
                    value={pkg.status || 'Pending'}
                    disabled={updatingRowId === idStr || Boolean(pkg.external_pickup_id || pkg.delivery_id)}
                    onChange={(e) => {
                      const nextStatus = e.target.value;

                      if (
                        nextStatus === 'Pending' ||
                        nextStatus === 'Delivered' ||
                        nextStatus === 'Unattended'
                      ) {
                        void handleQuickStatusChange(
                          pkg,
                          nextStatus
                        );
                      }
                    }}
                    className="p-1.5 border border-gray-300 rounded font-bold text-xs bg-white"
                  >
                    <option value="Pending">
                      Pending
                    </option>

                    <option value="Delivered">
                      Delivered
                    </option>

                    {isUnattended && (
                      <option value="Unattended">
                        Unattended
                      </option>
                    )}
                  </select>
                </td>

                {/* Review Status */}
                <td className="py-2.5 px-2">
                  {isUnattended ? (
                    <div>

                      <span
                        className={`inline-block px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${reviewClass}`}
                      >
                        {reviewStatus}
                      </span>

                      {pkg.reviewed_by && (
                        <div className="mt-1 text-xs text-gray-500">
                          By: {pkg.reviewed_by}
                        </div>
                      )}

                      {pkg.reviewed_at && (
                        <div className="text-[10px] text-gray-500">
                          {formatDateTime(pkg.reviewed_at)}
                        </div>
                      )}

                    </div>
                  ) : (
                    <span className="text-gray-400">
                      —
                    </span>
                  )}
                </td>

                {/* Package Actions */}
                <td className="py-2.5 px-2">
                  <div className="flex flex-wrap gap-1.5 min-w-[130px]">

                    {/* View Media */}
                    <button
                      type="button"
                      onClick={() =>
                        void openPackageMedia(pkg)
                      }
                      className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold"
                    >
                      Media
                    </button>

                    {/* Edit Package */}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPkg({ ...pkg })
                      }
                      className="px-2.5 py-1 rounded bg-blue-100 hover:bg-blue-200 text-blue-900 text-xs font-bold"
                    >
                      Edit
                    </button>

                    {/* Review Unattended Mail */}
                    {isUnattended && (
                      <button
                        type="button"
                        onClick={() =>
                          setReviewingPkg({ ...pkg })
                        }
                        className="px-2.5 py-1 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold"
                      >
                        Review
                      </button>
                    )}

                    {/* Delete Package */}
                    <button
                      type="button"
                      onClick={() =>
                        void handleDeletePackage(pkg)
                      }
                      className="px-2.5 py-1 rounded bg-red-100 hover:bg-red-200 text-red-900 text-xs font-bold"
                    >
                      Delete
                    </button>

                  </div>
                </td>

              </tr>
            );
          })}

        </tbody>
      </table>
    </div>
  );
}
