
'use client';

import type {
  AdminPackageRow,
  PackageStatus,
} from '../types';

import { exportToCsv } from '../utils/exportCsv';
import { exportToPdf } from '../utils/exportPdf';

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

  const selectedCount = selectedPackages.length;

  if (selectedIds.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-blue-50 border border-blue-200 px-4 py-3 rounded-lg">

      {/* Selected Record Count */}
      <span className="text-sm font-bold text-blue-950">
        {selectedCount} record(s) selected
      </span>

      <div className="flex flex-wrap gap-2">

        {/* Export Selected PDF */}
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() =>
            void exportToPdf(
              selectedPackages,
              'Selected Mailroom Package Records'
            )
          }
          className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold"
        >
          Export PDF ({selectedCount})
        </button>

        {/* Export Selected CSV */}
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() =>
            void exportToCsv(
              selectedPackages,
              'mailroom-selected-export'
            )
          }
          className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-black disabled:opacity-50 text-white text-xs font-bold"
        >
          Export CSV ({selectedCount})
        </button>

        {/* Mark Selected Packages Pending */}
        <button
          type="button"
          disabled={updatingBulkStatus || deletingBulk}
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
          disabled={updatingBulkStatus || deletingBulk}
          onClick={() =>
            void handleBulkStatusUpdate('Delivered')
          }
          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
        >
          Mark Delivered
        </button>

        {/* Delete Selected Records */}
        <button
          type="button"
          disabled={deletingBulk || updatingBulkStatus}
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
