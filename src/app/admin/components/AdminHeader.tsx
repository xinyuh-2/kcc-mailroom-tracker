'use client';

import type { AdminView, AdminPackageRow } from '../types';
import { exportToCsv } from '../utils/exportCsv';
import { exportToPdf } from '../utils/exportPdf';

interface AdminHeaderProps {
  activeView: AdminView;
  setActiveView: (view: AdminView) => void;
  packages: AdminPackageRow[];
  filteredPackages: AdminPackageRow[];
}

export default function AdminHeader({
  activeView,
  setActiveView,
  packages,
  filteredPackages,
}: AdminHeaderProps) {
  const pendingCount = packages.filter(
    (p) => p.status === 'Pending'
  ).length;

  // Count all unattended mail reports
  const unattendedPackages = packages.filter(
    (p) =>
      p.is_unattended === true ||
      String(p.status) === 'Unattended'
  );

  // Count reports that still require review
  const awaitingReviewCount = unattendedPackages.filter(
    (p) =>
      (p.review_status || 'Awaiting Review') ===
      'Awaiting Review'
  ).length;

  return (
    <div className="bg-white p-6 rounded-xl shadow border border-gray-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">

      <div>
        <h1 className="text-2xl font-extrabold text-gray-900">
          Mailroom Manager Console
        </h1>

        <p className="text-sm font-semibold text-gray-600">
          Full database control • {packages.length} total packages
          ({pendingCount} pending)
        </p>

        {/* Unattended Mail Alert */}
        {awaitingReviewCount > 0 && (
          <button
            type="button"
            onClick={() => setActiveView('unattended')}
            className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 hover:bg-amber-100"
          >
            ⚠ {awaitingReviewCount} unattended mail{' '}
            {awaitingReviewCount === 1 ? 'report' : 'reports'}{' '}
            awaiting review
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">

        {/* All Records */}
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

        {/* Package Intake */}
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

        {/* Package Delivery */}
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
        {/* External Package Pickup */}
<button
  type="button"
  onClick={() => setActiveView('external-pickup')}
  className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
    activeView === 'external-pickup'
      ? 'bg-blue-700 text-white'
      : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
  }`}
>
  External Pickup
</button>

        {/* Mailroom Staff Management */}
        <button
          type="button"
          onClick={() => setActiveView('staff')}
          className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
            activeView === 'staff'
              ? 'bg-violet-700 text-white'
              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
          }`}
        >
          Staff Management
        </button>

        {/* Security Guard Management */}
        <button
          type="button"
          onClick={() => setActiveView('guards')}
          className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
            activeView === 'guards'
              ? 'bg-rose-700 text-white'
              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
          }`}
        >
          Security Guards
        </button>

        {/* Security Guard Intake */}
        <button
          type="button"
          onClick={() => setActiveView('guard-intake')}
          className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
            activeView === 'guard-intake'
              ? 'bg-teal-700 text-white'
              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
          }`}
        >
          Security Guard Intake
        </button>

        {/* Unattended Mail Review */}
        <button
          type="button"
          onClick={() => setActiveView('unattended')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-bold text-sm ${
            activeView === 'unattended'
              ? 'bg-amber-700 text-white'
              : awaitingReviewCount > 0
                ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
          }`}
        >
          Unattended Mail

          {awaitingReviewCount > 0 && (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-extrabold text-white">
              {awaitingReviewCount}
            </span>
          )}
        </button>

        {/* Form Configuration */}
        <button
          type="button"
          onClick={() => setActiveView('form-config')}
          className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
            activeView === 'form-config'
              ? 'bg-slate-700 text-white'
              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
          }`}
        >
          Form Configuration
        </button>

        <button type="button" onClick={() => setActiveView('data-retention')}
          className={`px-4 py-2.5 rounded-lg font-bold text-sm ${activeView === 'data-retention' ? 'bg-slate-700 text-white' : 'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}>
          Data Retention
        </button>

        {/* Manager Accounts */}
<button
  type="button"
  onClick={() => setActiveView('manager-accounts')}
  className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
    activeView === 'manager-accounts'
      ? 'bg-slate-700 text-white'
      : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
  }`}
>
  Manager Accounts
</button>

        {/* CSV Export */}
        <button
          type="button"
          onClick={() =>
            void exportToCsv(
              filteredPackages,
              'mailroom-filtered-export'
            )
          }
          className="px-4 py-2.5 rounded-lg font-bold text-sm bg-emerald-700 hover:bg-emerald-800 text-white"
        >
          Export Filtered CSV ({filteredPackages.length})
        </button>

        {/* PDF Export */}
        <button
          type="button"
          onClick={() =>
            void exportToPdf(
              filteredPackages,
              'Mailroom Filtered Report'
            )
          }
          className="px-4 py-2.5 rounded-lg font-bold text-sm bg-indigo-700 hover:bg-indigo-800 text-white"
        >
          Export PDF ({filteredPackages.length})
        </button>

      </div>
    </div>
  );
}
