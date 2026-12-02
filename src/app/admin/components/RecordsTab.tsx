
'use client';

import type { ReactNode } from 'react';
import type {
  AdminPackageRow,
  StatusFilter,
} from '../types';

import { exportToCsv } from '../utils/exportCsv';
import SecurityGuardManager from '@/components/SecurityGuardManager';

interface RecordsTabProps {
  packages: AdminPackageRow[];
  search: string;
  setSearch: (value: string) => void;
  statusFilter: StatusFilter;
  setStatusFilter: (value: StatusFilter) => void;
  children: ReactNode;
}

export default function RecordsTab({
  packages,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  children,
}: RecordsTabProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-xl shadow border border-gray-200 space-y-4">

        {/* Search and Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">

          {/* Search Bar */}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tracking #, recipient, building, manager note..."
            className="flex-1 p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
          />

          <div className="flex flex-wrap gap-2">

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as StatusFilter
                )
              }
              className="p-2.5 text-base border-2 border-gray-400 rounded-lg font-semibold bg-white"
            >
              <option value="All">
                All Statuses
              </option>

              <option value="Pending">
                Pending Only
              </option>

              <option value="Delivered">
                Delivered Only
              </option>
            </select>

            {/* Export All Records */}
            <button
              type="button"
              onClick={() =>
                void exportToCsv(
                  packages,
                  'mailroom-all-export'
                )
              }
              className="px-4 py-2.5 rounded-lg font-bold text-sm bg-gray-900 hover:bg-black text-white"
            >
              Export All ({packages.length})
            </button>

          </div>
        </div>

        {/* Bulk Actions and Package Table */}
        {children}

      </div>

      {/* Security Guard Roster */}
      <SecurityGuardManager />

    </div>
  );
}
