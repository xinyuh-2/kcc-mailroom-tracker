'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type {
  AdminPackageRow,
  StatusFilter,
} from '../types';

import RecordsCalendar from './RecordsCalendar';
import type { DateField } from './RecordsCalendar';

import { exportToCsv } from '../utils/exportCsv';

interface RecordsTabProps {
  packages: AdminPackageRow[];
  calendarPackages: AdminPackageRow[];
  filteredPackages: AdminPackageRow[];

  search: string;
  setSearch: (value: string) => void;

  statusFilter: StatusFilter;
  setStatusFilter: (value: StatusFilter) => void;

  dateField: DateField;
  setDateField: (value: DateField) => void;

  selectedDate: string;
  setSelectedDate: (value: string) => void;

  selectedMonth: string;
  setSelectedMonth: (value: string) => void;

  startDate: string;
  setStartDate: (value: string) => void;

  endDate: string;
  setEndDate: (value: string) => void;

  sortOrder: 'newest' | 'oldest';
  setSortOrder: (value: 'newest' | 'oldest') => void;

  clearDateFilters: () => void;

  children: ReactNode;
}

export default function RecordsTab({
  packages,
  calendarPackages,
  filteredPackages,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  dateField,
  setDateField,
  selectedDate,
  setSelectedDate,
  selectedMonth,
  setSelectedMonth,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  sortOrder,
  setSortOrder,
  clearDateFilters,
  children,
}: RecordsTabProps) {

  const [calendarOpen, setCalendarOpen] = useState(false);

  const calendarRef = useRef<HTMLDivElement>(null);
  const calendarButtonRef = useRef<HTMLButtonElement>(null);

  const inputClass =
    'w-full px-2.5 py-2 text-xs border border-gray-300 rounded-md bg-white text-gray-900 focus:border-blue-600 focus:outline-none';

  const hasDateFilter = Boolean(
    selectedDate ||
    selectedMonth ||
    startDate ||
    endDate
  );

  const invalidRange = Boolean(
    startDate && endDate && startDate > endDate
  );

  // Close the calendar when clicking outside
  // or pressing Escape.
  useEffect(() => {
    if (!calendarOpen) return;

    function handleOutsideClick(event: PointerEvent) {
      if (
        calendarRef.current &&
        !calendarRef.current.contains(event.target as Node)
      ) {
        setCalendarOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCalendarOpen(false);
        calendarButtonRef.current?.focus();
      }
    }

    document.addEventListener(
      'pointerdown',
      handleOutsideClick
    );

    document.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        'pointerdown',
        handleOutsideClick
      );

      document.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [calendarOpen]);

  function handleSelectDate(date: string) {
    setSelectedMonth('');
    setStartDate('');
    setEndDate('');
    setSelectedDate(date);
  }

  function clearAllFilters() {
    setSearch('');
    setStatusFilter('All');
    clearDateFilters();
    setDateField('received_at');
    setSortOrder('newest');
    setCalendarOpen(false);
  }

  const activeDateLabel = selectedDate
    ? selectedDate.split('/').join(' – ')
    : selectedMonth
      ? selectedMonth
      : startDate || endDate
        ? `${startDate || 'Any date'} – ${endDate || 'Any date'}`
        : 'All Dates';

  const pendingCount = filteredPackages.filter(
    (p) => p.status === 'Pending'
  ).length;

  const deliveredCount = filteredPackages.filter(
    (p) => p.status === 'Delivered'
  ).length;

  return (
    <div className="space-y-4">

      {/* Compact Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">

        <div className="bg-white border rounded-lg px-4 py-2">
          <p className="text-xs font-semibold text-gray-500">
            Total Records
          </p>
          <p className="text-xl font-extrabold text-gray-900">
            {packages.length}
          </p>
        </div>

        <div className="bg-white border rounded-lg px-4 py-2">
          <p className="text-xs font-semibold text-gray-500">
            Matching Records
          </p>
          <p className="text-xl font-extrabold text-blue-700">
            {filteredPackages.length}
          </p>
        </div>

        <div className="bg-white border rounded-lg px-4 py-2">
          <p className="text-xs font-semibold text-gray-500">
            Pending
          </p>
          <p className="text-xl font-extrabold text-amber-600">
            {pendingCount}
          </p>
        </div>

        <div className="bg-white border rounded-lg px-4 py-2">
          <p className="text-xs font-semibold text-gray-500">
            Delivered
          </p>
          <p className="text-xl font-extrabold text-emerald-700">
            {deliveredCount}
          </p>
        </div>

      </div>

      {/* Main Records Panel */}
      <div className="bg-white p-4 rounded-xl shadow border border-gray-200 space-y-3">

        {/* Header */}
        <div className="flex items-center justify-between gap-3">

          <div>
            <h3 className="text-lg font-extrabold text-gray-900">
              Package Records
            </h3>

            <p className="text-xs text-gray-500">
              Showing {filteredPackages.length} of {packages.length} records
            </p>
          </div>

          {/* Floating Calendar */}
          <div
            ref={calendarRef}
            className="relative shrink-0"
          >

            <button
              ref={calendarButtonRef}
              type="button"
              title="Calendar and date filters"
              aria-label="Calendar and date filters"
              aria-expanded={calendarOpen}
              aria-controls="records-calendar-popup"
              onClick={() =>
                setCalendarOpen((previous) => !previous)
              }
              className={`relative w-9 h-9 flex items-center justify-center rounded-lg border transition ${
                calendarOpen || hasDateFilter
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
              }`}
            >

              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect
                  x="3"
                  y="5"
                  width="18"
                  height="16"
                  rx="2"
                />
                <path d="M16 3v4M8 3v4M3 10h18" />
                <path d="M8 14h2M14 14h2M8 17h2M14 17h2" />
              </svg>

              {hasDateFilter && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-orange-400 border border-white rounded-full" />
              )}

            </button>

            {/* Calendar Popup */}
            {calendarOpen && (
              <div
                id="records-calendar-popup"
                role="region"
                aria-label="Calendar and date filters"
                className="absolute right-0 top-full mt-2 z-50 w-[366px] max-w-[calc(100vw-48px)] max-h-[70vh] overflow-y-auto bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-3"
              >

                <div className="flex items-center justify-between">

                  <h4 className="text-sm font-bold text-gray-900">
                    Date Filters
                  </h4>

                  <button
                    type="button"
                    aria-label="Close calendar"
                    onClick={() => {
                      setCalendarOpen(false);
                      calendarButtonRef.current?.focus();
                    }}
                    className="w-6 h-6 rounded-md text-gray-500 hover:bg-gray-100 text-lg"
                  >
                    ×
                  </button>

                </div>

                {/* Intake or Release Date */}
                <select
                  aria-label="Filter by date type"
                  value={dateField}
                  onChange={(e) =>
                    setDateField(e.target.value as DateField)
                  }
                  className={inputClass}
                >
                  <option value="received_at">
                    Intake Date
                  </option>

                  <option value="delivered_at">
                    Release Date
                  </option>
                </select>

                <RecordsCalendar
                  packages={calendarPackages}
                  selectedDate={selectedDate}
                  onSelectDate={handleSelectDate}
                  dateField={dateField}
                />

                <label className="block text-xs font-semibold text-gray-600">
                  Sort Order
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
                    className={`${inputClass} mt-1`}
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setCalendarOpen(false);
                    calendarButtonRef.current?.focus();
                  }}
                  className="w-full py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
                >
                  Done
                </button>

              </div>
            )}

          </div>

        </div>

        {/* Search and Status Toolbar */}
        <div className="flex flex-col sm:flex-row gap-2">

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tracking #, recipient, building..."
            className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:border-blue-600 focus:outline-none"
          />

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as StatusFilter)
            }
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white font-semibold"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Delivered">Delivered</option>
            <option value="Unattended">Unattended</option>
          </select>

        </div>

        {/* Active Filter and Export Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">

          <div className="flex flex-wrap items-center gap-2">

            <span
              className={`text-xs font-semibold ${
                hasDateFilter
                  ? 'text-blue-700 bg-blue-50 px-2 py-1 rounded-md'
                  : 'text-gray-500'
              }`}
            >
              {dateField === 'received_at'
                ? 'Intake'
                : 'Release'}: {activeDateLabel}
            </span>

            {hasDateFilter && (
              <button
                type="button"
                onClick={() => { clearDateFilters(); setCalendarOpen(false); }}
                className="text-xs text-gray-500 hover:text-red-600 font-semibold"
              >
                Clear ×
              </button>
            )}

            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs text-gray-500 hover:text-gray-900 font-semibold"
            >
              Reset All
            </button>

          </div>

          <div className="flex flex-wrap gap-2">

            <button
              type="button"
              disabled={
                filteredPackages.length === 0 ||
                invalidRange
              }
              onClick={() =>
                void exportToCsv(
                  filteredPackages,
                  'mailroom-filtered-export'
                )
              }
              className="px-3 py-2 rounded-md font-bold text-xs bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
            >
              CSV Filtered ({filteredPackages.length})
            </button>

            <button
              type="button"
              disabled={packages.length === 0}
              onClick={() =>
                void exportToCsv(
                  packages,
                  'mailroom-all-export'
                )
              }
              className="px-3 py-2 rounded-md font-bold text-xs bg-gray-900 hover:bg-black text-white disabled:opacity-50"
            >
              CSV All ({packages.length})
            </button>

          </div>

        </div>

        {/* Bulk Actions and Package Table */}
        {children}

      </div>

    </div>
  );
}
