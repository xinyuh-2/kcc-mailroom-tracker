'use client';

import { useMemo, useState } from 'react';
import type { AdminPackageRow } from '../types';

export type DateField = 'received_at' | 'delivered_at';

export type CalendarMode =
  | 'day'
  | 'week'
  | 'month'
  | 'range'
  | 'all';

interface Props {
  packages: AdminPackageRow[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  dateField: DateField;
}

export function hawaiiDate(
  value: string | null | undefined
) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Pacific/Honolulu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find(
    (p) => p.type === 'year'
  )?.value;

  const month = parts.find(
    (p) => p.type === 'month'
  )?.value;

  const day = parts.find(
    (p) => p.type === 'day'
  )?.value;

  return `${year}-${month}-${day}`;
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function addDays(value: string, days: number) {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKey(date);
}

function getWeekRange(value: string) {
  const date = parseDate(value);
  const start = addDays(value, -date.getUTCDay());

  return {
    start,
    end: addDays(start, 6),
  };
}

function getMonthRange(year: number, month: number) {
  return {
    start: dateKey(
      new Date(Date.UTC(year, month, 1))
    ),
    end: dateKey(
      new Date(Date.UTC(year, month + 1, 0))
    ),
  };
}

// Supports single dates and inclusive date ranges.
export function matchesDateFilter(
  value: string | null | undefined,
  selectedDate: string
) {
  if (!selectedDate) return true;

  const date = hawaiiDate(value);

  if (!date) return false;

  const [start, end] = selectedDate.split('/');

  if (!end) return date === start;

  return date >= start && date <= end;
}

function formatLabel(value: string) {
  if (!value) return '';

  return parseDate(value).toLocaleDateString(
    'en-US',
    {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }
  );
}

export default function RecordsCalendar({
  packages,
  selectedDate,
  onSelectDate,
  dateField,
}: Props) {
  const today = hawaiiDate(
    new Date().toISOString()
  );

  const initialDate =
    selectedDate.split('/')[0] || today;

  const [year, setYear] = useState(
    Number(initialDate.slice(0, 4))
  );

  const [month, setMonth] = useState(
    Number(initialDate.slice(5, 7)) - 1
  );

  const [mode, setMode] =
    useState<CalendarMode>(
      selectedDate.includes('/')
        ? 'range'
        : selectedDate
          ? 'day'
          : 'all'
    );

  const [rangeStart, setRangeStart] = useState(
    selectedDate.split('/')[0] || ''
  );

  const [rangeEnd, setRangeEnd] = useState(
    selectedDate.split('/')[1] || ''
  );

  const [selectingEnd, setSelectingEnd] =
    useState(false);

  const counts = useMemo(() => {
    const result: Record<string, number> = {};

    for (const pkg of packages) {
      const date = hawaiiDate(pkg[dateField]);

      if (!date) continue;

      result[date] = (result[date] || 0) + 1;
    }

    return result;
  }, [packages, dateField]);

  const monthPrefix =
    `${year}-${String(month + 1).padStart(2, '0')}`;

  const firstDay = new Date(
    Date.UTC(year, month, 1)
  ).getUTCDay();

  const daysInMonth = new Date(
    Date.UTC(year, month + 1, 0)
  ).getUTCDate();

  const monthTotal = Object.entries(counts)
    .filter(([date]) =>
      date.startsWith(monthPrefix)
    )
    .reduce(
      (total, [, count]) => total + count,
      0
    );

  const selectedTotal = useMemo(() => {
    return packages.filter((pkg) =>
      matchesDateFilter(
        pkg[dateField],
        selectedDate
      )
    ).length;
  }, [packages, dateField, selectedDate]);

  const monthLabel = new Date(
    Date.UTC(year, month, 1)
  ).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const [selectedStart, selectedEnd] =
    selectedDate.split('/');

  function applyRange(start: string, end: string) {
    if (!start || !end) return;

    const first = start <= end ? start : end;
    const last = start <= end ? end : start;

    setRangeStart(first);
    setRangeEnd(last);
    setSelectingEnd(false);

    onSelectDate(`${first}/${last}`);
  }

  function showMonth(value: string) {
    setYear(Number(value.slice(0, 4)));
    setMonth(Number(value.slice(5, 7)) - 1);
  }

  function changeMonth(direction: number) {
    const next = new Date(
      Date.UTC(year, month + direction, 1)
    );

    const nextYear = next.getUTCFullYear();
    const nextMonth = next.getUTCMonth();

    setYear(nextYear);
    setMonth(nextMonth);

    if (mode === 'month') {
      const range = getMonthRange(
        nextYear,
        nextMonth
      );

      applyRange(range.start, range.end);
    }
  }

  function changeMode(nextMode: CalendarMode) {
    setMode(nextMode);
    setSelectingEnd(false);

    const anchor =
      selectedStart?.startsWith(monthPrefix)
        ? selectedStart
        : today.startsWith(monthPrefix)
          ? today
          : `${monthPrefix}-01`;

    if (nextMode === 'all') {
      onSelectDate('');
      setRangeStart('');
      setRangeEnd('');
    }

    if (nextMode === 'day') {
      onSelectDate(anchor);
    }

    if (nextMode === 'week') {
      const range = getWeekRange(anchor);
      applyRange(range.start, range.end);
    }

    if (nextMode === 'month') {
      const range = getMonthRange(year, month);
      applyRange(range.start, range.end);
    }

    if (nextMode === 'range') {
      setRangeStart('');
      setRangeEnd('');
      onSelectDate('');
    }
  }

  function handleDateClick(date: string) {
    if (mode === 'all' || mode === 'day') {
      setMode('day');
      onSelectDate(date);
      return;
    }

    if (mode === 'week') {
      const range = getWeekRange(date);
      applyRange(range.start, range.end);
      return;
    }

    if (mode === 'month') {
      const range = getMonthRange(year, month);
      applyRange(range.start, range.end);
      return;
    }

    if (mode === 'range') {
      if (!selectingEnd || !rangeStart) {
        setRangeStart(date);
        setRangeEnd('');
        setSelectingEnd(true);
      } else {
        applyRange(rangeStart, date);
      }
    }
  }

  function goToToday() {
    showMonth(today);
    setMode('day');
    setSelectingEnd(false);
    onSelectDate(today);
  }

  function clearFilter() {
    setMode('all');
    setRangeStart('');
    setRangeEnd('');
    setSelectingEnd(false);
    onSelectDate('');
  }

  const modes: {
    value: CalendarMode;
    label: string;
  }[] = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
    { value: 'range', label: 'Range' },
    { value: 'all', label: 'All' },
  ];

  return (
    <div className="w-full max-w-[340px] bg-white space-y-3 text-gray-900">

      {/* Filter Modes */}
      <div className="grid grid-cols-5 gap-1 bg-gray-100 p-1 rounded-lg">
        {modes.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={mode === item.value}
            onClick={() => changeMode(item.value)}
            className={`px-1 py-2 text-xs font-semibold rounded-md transition ${
              mode === item.value
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-gray-600 hover:bg-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Custom Date Range */}
      {mode === 'range' && (
        <div className="space-y-2 bg-gray-50 rounded-lg p-2">

          <div className="grid grid-cols-2 gap-2">

            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-gray-600 mb-1">
                Start date
              </label>

              <input
                type="date"
                aria-label="Start date"
                value={rangeStart}
                onChange={(e) => {
                  setRangeStart(e.target.value);
                  setSelectingEnd(false);

                  if (e.target.value) {
                    showMonth(e.target.value);
                  }
                }}
                className="w-full min-w-0 border border-gray-300 rounded-md p-1.5 text-xs bg-white"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-gray-600 mb-1">
                End date
              </label>

              <input
                type="date"
                aria-label="End date"
                value={rangeEnd}
                onChange={(e) =>
                  setRangeEnd(e.target.value)
                }
                className="w-full min-w-0 border border-gray-300 rounded-md p-1.5 text-xs bg-white"
              />
            </div>

          </div>

          <button
            type="button"
            disabled={!rangeStart || !rangeEnd}
            onClick={() =>
              applyRange(rangeStart, rangeEnd)
            }
            className="w-full bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold py-2 rounded-md disabled:opacity-40"
          >
            Apply Date Range
          </button>

          <p className="text-[10px] text-gray-500 text-center">
            {selectingEnd
              ? 'Now select the ending date.'
              : 'Enter dates or select two calendar days.'}
          </p>

        </div>
      )}

      {/* Month Navigation */}
      <div className="flex items-center justify-between">

        <button
          type="button"
          aria-label="Previous month"
          onClick={() => changeMonth(-1)}
          className="w-8 h-8 rounded-md hover:bg-gray-100 text-lg font-bold"
        >
          ‹
        </button>

        <div className="text-center">
          <h4 className="text-sm font-bold">
            {monthLabel}
          </h4>

          <p className="text-[10px] text-gray-500">
            {monthTotal} records this month
          </p>
        </div>

        <button
          type="button"
          aria-label="Next month"
          onClick={() => changeMonth(1)}
          className="w-8 h-8 rounded-md hover:bg-gray-100 text-lg font-bold"
        >
          ›
        </button>

      </div>

      {/* Monthly Calendar */}
      <div className="grid grid-cols-7 gap-0.5">

        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
          .map((day) => (
            <div
              key={day}
              className="text-center text-[10px] font-semibold text-gray-500 py-1"
            >
              {day}
            </div>
          ))}

        {Array.from(
          { length: firstDay },
          (_, i) => (
            <div key={`blank-${i}`} />
          )
        )}

        {Array.from(
          { length: daysInMonth },
          (_, i) => {
            const day = i + 1;

            const date =
              `${monthPrefix}-${String(day).padStart(2, '0')}`;

            const count = counts[date] || 0;

            const selected = Boolean(
              selectedStart &&
              (selectedEnd
                ? date >= selectedStart &&
                  date <= selectedEnd
                : date === selectedStart)
            );

            const isEndpoint =
              date === selectedStart ||
              date === selectedEnd ||
              (selectingEnd &&
                date === rangeStart);

            const isToday = today === date;

            return (
              <button
                key={date}
                type="button"
                title={`${date}: ${count} records`}
                aria-label={`${date}, ${count} records`}
                aria-pressed={selected}
                onClick={() =>
                  handleDateClick(date)
                }
                className={`h-10 rounded-md flex flex-col items-center justify-center transition ${
                  isEndpoint
                    ? 'bg-blue-700 text-white'
                    : selected
                      ? 'bg-blue-200 text-blue-900'
                      : count > 0
                        ? 'bg-blue-50 hover:bg-blue-100 text-blue-900'
                        : 'hover:bg-gray-100 text-gray-700'
                } ${
                  isToday
                    ? 'ring-1 ring-inset ring-blue-500'
                    : ''
                }`}
              >
                <span className="text-xs font-semibold">
                  {day}
                </span>

                {count > 0 && (
                  <span
                    className={`text-[9px] leading-none font-bold ${
                      isEndpoint
                        ? 'text-white'
                        : 'text-blue-600'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          }
        )}

      </div>

      {/* Selected Period Summary */}
      <div className="bg-blue-50 border border-blue-100 rounded-lg p-2">

        <p className="text-[10px] font-semibold uppercase text-blue-600">
          {dateField === 'received_at'
            ? 'Intake date'
            : 'Release date'}
        </p>

        <p className="text-xs font-bold text-blue-900 mt-1">
          {!selectedStart
            ? 'All dates'
            : selectedEnd
              ? `${formatLabel(selectedStart)} – ${formatLabel(selectedEnd)}`
              : formatLabel(selectedStart)}
        </p>

        <p className="text-[11px] text-blue-700 mt-1">
          {selectedTotal} matching records
        </p>

      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-gray-100 pt-2">

        <button
          type="button"
          onClick={goToToday}
          className="px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded"
        >
          Today
        </button>

        <span className="text-[10px] text-gray-400">
          Hawaiʻi time
        </span>

        <button
          type="button"
          onClick={clearFilter}
          className="px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded"
        >
          Clear
        </button>

      </div>

    </div>
  );
}
