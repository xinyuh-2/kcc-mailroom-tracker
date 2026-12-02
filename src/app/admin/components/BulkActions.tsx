
'use client';

import type {
  AdminPackageRow,
  PackageStatus,
} from '../types';

import { exportToCsv } from '../utils/exportCsv';

interface BulkActionsProps {
  selectedIds: string[];
  selectedPackages: AdminPackageRow[];
  updatingBulkStatus: boolean;
  deletingBulk: boolean;

  handleBulkStatusUpdate: (
    status: PackageStatus
  ) => Promise<void>;

  handleBulkDelete: () => Promise<void>;
}

export default function BulkActions({
  selectedIds,
  selectedPackages,
  updatingBulkStatus,
  deletingBulk,
  handleBulkStatusUpdate,
  handleBulkDelete,
}: BulkActionsProps) {

  // Hide toolbar when no records are selected
  if (selectedIds.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-blue-50 border border-blue-200 px-4 py-3 rounded-lg">

      {/* Selected Record Count */}
      <span className="text-sm font-bold text-blue-950">
        {selectedIds.length} record(s) selected
      </span>

      <div className="flex flex-wrap gap-2">

        {/* Mark Selected Packages Pending */}
        <button
          type="button"
          disabled={updatingBulkStatus}
          onClick={() =>
            void handleBulkStatusUpdate('Pending')
          }
          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold"
        >
          Mark Pending
        </button>

        {/* Mark Selected Packages Delivered */}
        <button
          type="button"
          disabled={updatingBulkStatus}
          onClick={() =>
            void handleBulkStatusUpdate('Delivered')
          }
          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
        >
          Mark Delivered
        </button>

        {/* Export Selected Records */}
        <button
          type="button"
          onClick={() =>
            void exportToCsv(
              selectedPackages,
              'mailroom-selected-export'
            )
          }
          className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold"
        >
          Export Selected CSV
        </button>

        {/* Delete Selected Records */}
        <button
          type="button"
          disabled={deletingBulk}
          onClick={() =>
            void handleBulkDelete()
          }
          className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-bold"
        >
          {deletingBulk
            ? 'Deleting...'
            : 'Delete Selected'}
        </button>

      </div>
    </div>
  );
}
