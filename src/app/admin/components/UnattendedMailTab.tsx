
'use client';

import { useMemo, useState } from 'react';
import type {
  AdminPackageRow,
  ReviewFilter,
  ReviewStatus,
} from '../types';

interface UnattendedMailTabProps {
  packages: AdminPackageRow[];
  loading: boolean;
  onReview: (pkg: AdminPackageRow) => void;
  onViewMedia: (pkg: AdminPackageRow) => void;
}

function getReviewStatus(pkg: AdminPackageRow): ReviewStatus {
  return pkg.review_status || 'Awaiting Review';
}

const STATUS_STYLES: Record<ReviewStatus, string> = {
  'Awaiting Review': 'bg-amber-100 text-amber-800',
  Reviewed: 'bg-blue-100 text-blue-800',
  Resolved: 'bg-green-100 text-green-800',
};

function formatDate(value?: string | null) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleString('en-US', {
    timeZone: 'Pacific/Honolulu',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function UnattendedMailTab({
  packages,
  loading,
  onReview,
  onViewMedia,
}: UnattendedMailTabProps) {
  const [search, setSearch] = useState('');
  const [reviewFilter, setReviewFilter] =
    useState<ReviewFilter>('All');

  const unattendedPackages = useMemo(() => {
    return packages.filter(
      (pkg) =>
        pkg.is_unattended === true ||
        String(pkg.status) === 'Unattended'
    );
  }, [packages]);

  const stats = useMemo(() => {
    return {
      total: unattendedPackages.length,
      awaiting: unattendedPackages.filter(
        (pkg) => getReviewStatus(pkg) === 'Awaiting Review'
      ).length,
      reviewed: unattendedPackages.filter(
        (pkg) => getReviewStatus(pkg) === 'Reviewed'
      ).length,
      resolved: unattendedPackages.filter(
        (pkg) => getReviewStatus(pkg) === 'Resolved'
      ).length,
    };
  }, [unattendedPackages]);

  const filteredPackages = useMemo(() => {
    const query = search.trim().toLowerCase();

    return unattendedPackages
      .filter((pkg) => {
        const status = getReviewStatus(pkg);

        if (
          reviewFilter !== 'All' &&
          status !== reviewFilter
        ) {
          return false;
        }

        const searchableText = [
          pkg.internal_tracking_number,
          pkg.tracking_number,
          pkg.recipient_name,
          pkg.recipient_email,
          pkg.carrier,
          pkg.received_by,
          pkg.found_building,
          pkg.found_location,
          pkg.stored_location,
          pkg.building,
          pkg.room_number,
          pkg.notes,
          pkg.manager_notes,
          pkg.reviewed_by,
          status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchableText.includes(query);
      })
      .sort((a, b) => {
        const order: Record<ReviewStatus, number> = {
          'Awaiting Review': 0,
          Reviewed: 1,
          Resolved: 2,
        };

        const statusDifference =
          order[getReviewStatus(a)] -
          order[getReviewStatus(b)];

        if (statusDifference !== 0) {
          return statusDifference;
        }

        return (
          new Date(b.received_at || 0).getTime() -
          new Date(a.received_at || 0).getTime()
        );
      });
  }, [unattendedPackages, search, reviewFilter]);

  const statCards: {
    label: string;
    value: number;
    color: string;
    filter: ReviewFilter;
  }[] = [
    {
      label: 'Total Reports',
      value: stats.total,
      color: 'text-gray-900',
      filter: 'All',
    },
    {
      label: 'Awaiting Review',
      value: stats.awaiting,
      color: 'text-amber-600',
      filter: 'Awaiting Review',
    },
    {
      label: 'Reviewed',
      value: stats.reviewed,
      color: 'text-blue-600',
      filter: 'Reviewed',
    },
    {
      label: 'Resolved',
      value: stats.resolved,
      color: 'text-green-600',
      filter: 'Resolved',
    },
  ];

  return (
    <div className="space-y-6 text-gray-900">
      {/* Page heading */}
      <div>
        <h2 className="text-2xl font-extrabold">
          Unattended Mail Review
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Review unattended mail reported by campus security.
        </p>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={() => setReviewFilter(stat.filter)}
            className={`rounded-xl border bg-white p-4 text-left
              shadow-sm transition hover:shadow-md
              ${
                reviewFilter === stat.filter
                  ? 'border-blue-500 ring-1 ring-blue-500'
                  : 'border-gray-200'
              }`}
          >
            <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
              {stat.label}
            </p>

            <p className={`mt-2 text-3xl font-extrabold ${stat.color}`}>
              {stat.value}
            </p>
          </button>
        ))}
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tracking number, building, guard..."
          className="min-w-0 flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
        />

        <select
          value={reviewFilter}
          onChange={(e) =>
            setReviewFilter(e.target.value as ReviewFilter)
          }
          className="rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm font-semibold"
        >
          <option value="All">All Review Statuses</option>
          <option value="Awaiting Review">
            Awaiting Review
          </option>
          <option value="Reviewed">Reviewed</option>
          <option value="Resolved">Resolved</option>
        </select>

        {(search || reviewFilter !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setReviewFilter('All');
            }}
            className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-semibold hover:bg-gray-50"
          >
            Clear
          </button>
        )}
      </div>

      {/* Results count */}
      <p className="text-sm font-medium text-gray-500">
        Showing {filteredPackages.length} of{' '}
        {unattendedPackages.length} reports
      </p>

      {/* Loading and empty states */}
      {loading ? (
        <div className="rounded-xl border bg-white p-10 text-center text-gray-500">
          Loading unattended mail reports...
        </div>
      ) : filteredPackages.length === 0 ? (
        <div className="rounded-xl border bg-white p-10 text-center">
          <p className="font-bold text-gray-700">
            No unattended mail reports found
          </p>

          <p className="mt-2 text-sm text-gray-500">
            New reports submitted by security will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredPackages.map((pkg) => {
            const reviewStatus = getReviewStatus(pkg);

            return (
              <div
                key={pkg.id}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
              >
                {/* Card heading */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-5 py-4">
                  <div>
                    <p className="text-xs font-bold uppercase text-gray-500">
                      Internal Tracking Number
                    </p>

                    <h3 className="mt-1 break-all text-lg font-extrabold">
                      {pkg.internal_tracking_number ||
                        pkg.tracking_number ||
                        'Not assigned'}
                    </h3>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[reviewStatus]}`}
                  >
                    {reviewStatus}
                  </span>
                </div>

                {/* Package information */}
                <div className="space-y-4 p-5">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-semibold text-gray-500">
                        Carrier
                      </p>
                      <p className="mt-1 font-bold">
                        {pkg.carrier || 'Unknown'}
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

                    <div className="col-span-2">
                      <p className="text-xs font-semibold text-gray-500">
                        Reported At
                      </p>
                      <p className="mt-1 text-sm font-medium">
                        {formatDate(pkg.received_at)}
                      </p>
                    </div>
                  </div>

                  {/* Discovery information */}
                  <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-amber-800">
                      Discovery Information
                    </p>

                    <div>
                      <p className="text-xs text-gray-600">
                        Building Found
                      </p>
                      <p className="font-bold">
                        {pkg.found_building || 'Not specified'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-600">
                        Exact Location Found
                      </p>
                      <p className="break-words font-bold">
                        {pkg.found_location || 'Not specified'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-600">
                        Stored At
                      </p>
                      <p className="break-words font-bold">
                        {pkg.stored_location || 'Not specified'}
                      </p>
                    </div>
                  </div>

                  {/* Recipient information */}
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
                      Recipient Information
                    </p>

                    <p className="font-bold">
                      {pkg.recipient_name || 'Unknown Recipient'}
                    </p>

                    {pkg.recipient_email && (
                      <p className="break-all text-sm text-gray-600">
                        {pkg.recipient_email}
                      </p>
                    )}

                    {(pkg.building || pkg.room_number) && (
                      <p className="text-sm text-gray-600">
                        Destination: {pkg.building || 'Unknown'}
                        {pkg.room_number
                          ? ` — Room ${pkg.room_number}`
                          : ''}
                      </p>
                    )}

                    {pkg.tracking_number && (
                      <p className="break-all text-sm text-gray-600">
                        Carrier Tracking: {pkg.tracking_number}
                      </p>
                    )}
                  </div>

                  {/* Notes */}
                  {pkg.notes && (
                    <div className="rounded-lg bg-gray-50 p-3">
                      <p className="text-xs font-bold text-gray-500">
                        Security Notes
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                        {pkg.notes}
                      </p>
                    </div>
                  )}

                  {pkg.manager_notes && (
                    <div className="rounded-lg bg-blue-50 p-3">
                      <p className="text-xs font-bold text-blue-700">
                        Manager Notes
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                        {pkg.manager_notes}
                      </p>
                    </div>
                  )}

                  {/* Review history */}
                  {pkg.reviewed_at && (
                    <div className="border-t border-gray-100 pt-3 text-xs text-gray-500">
                      Last reviewed by{' '}
                      {pkg.reviewed_by || 'Mailroom Staff'}
                      {' · '}
                      {formatDate(pkg.reviewed_at)}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex gap-3 border-t border-gray-100 pt-4">
                    <button
                      type="button"
                      onClick={() => onViewMedia(pkg)}
                      className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm font-bold transition hover:bg-gray-50"
                    >
                      View Photos
                    </button>

                    <button
                      type="button"
                      onClick={() => onReview(pkg)}
                      className="flex-1 rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-blue-700"
                    >
                      Review &amp; Edit
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
