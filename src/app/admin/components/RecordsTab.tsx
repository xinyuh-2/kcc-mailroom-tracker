'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type {
  AdminPackageRow,
  StatusFilter,
} from '../types';

import RecordsCalendar from './RecordsCalendar';
import type { DateField } from './RecordsCalendar';

import { exportToPdf } from '../utils/exportPdf';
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

  children: (filters: ReactNode, csvActions: ReactNode) => ReactNode;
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

  const filters = <>
    <label className="relative min-w-[175px] flex-1">
      <svg aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input type="search" aria-label="Search records" value={search} onChange={e=>setSearch(e.target.value)}
        placeholder="Search records…" className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-2"/>
    </label>
    <select aria-label="Package status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value as StatusFilter)}>
      <option value="All">All statuses</option>
      <option value="Pending">Pending</option>
      <option value="Delivered">Delivered</option>
      <option value="Unattended">Unattended</option>
    </select>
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
              className={`relative h-[38px] px-3 gap-2 text-[13px] flex items-center justify-center rounded-lg border transition ${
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

              <span>{hasDateFilter ? activeDateLabel : "Dates"}</span>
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


    {(search || statusFilter!=='All' || hasDateFilter || sortOrder==='oldest' || dateField!=='received_at') &&
      <button type="button" className="text-xs font-medium text-blue-700" onClick={clearAllFilters}>Clear filters</button>}
  </>;
  const csvActions = (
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
              Filtered packages CSV ({filteredPackages.length})
            </button>
            <button type="button" disabled={!filteredPackages.length || invalidRange}
              onClick={()=>void exportToPdf(filteredPackages,'Mailroom Filtered Report')}>
              Filtered packages PDF ({filteredPackages.length})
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
              All packages CSV ({packages.length})
            </button>

          </div>
  );
  return children(filters, csvActions);
}
