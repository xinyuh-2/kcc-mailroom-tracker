'use client';

import { useEffect, useId, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { DynamicFieldProps } from './DynamicField';

export interface SelectablePackage {
  id: string;
  recipient_name: string | null;
  recipient_email: string | null;
  tracking_number: string | null;
  internal_tracking_number: string | null;
  carrier: string | null;
  carrier_type: string | null;
  building: string | null;
  room_number: string | null;
  notes: string | null;
  photo_url: string | null;
}

interface Props extends DynamicFieldProps {
  onPackagesChange?: (
    packages: SelectablePackage[]
  ) => void;
}

const normalize = (
  value: string | null | undefined
) => (value ?? '').trim().toLowerCase();

export function sameAddressee(
  packages: SelectablePackage[]
): boolean {
  const names = new Set(
    packages.map(p => normalize(p.recipient_name))
  );

  const emails = new Set(
    packages
      .map(p => normalize(p.recipient_email))
      .filter(Boolean)
  );

  return names.size <= 1 && emails.size <= 1;
}

export default function DynamicPackageSelector({
  field,
  value,
  onChange,
  error,
  disabled = false,
  onPackagesChange,
}: Props) {
  const id = useId();

  const [packages, setPackages] =
    useState<SelectablePackage[]>([]);

  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectionError, setSelectionError] =
    useState('');

  const [refreshKey, setRefreshKey] = useState(0);

  const selectedIds = Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === 'string'
      )
    : [];

  const multiple =
    field.settings.multiple !== false;

  useEffect(() => {
    let cancelled = false;

    async function loadPackages() {
      setLoading(true);
      setLoadError('');

      try {
        const { data, error } = await supabase
          .from('packages')
          .select(`
            id,
            recipient_name,
            recipient_email,
            tracking_number,
            internal_tracking_number,
            carrier,
            carrier_type,
            building,
            room_number,
            notes,
            photo_url
          `)
          .eq('status', 'Pending')
          .is('deleted_at', null)
          .is('delivery_id', null)
          .is('external_pickup_id', null)
          .order('received_at', {
            ascending: false,
          });

        if (error) throw error;

        if (!cancelled) {
          setPackages(data ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setPackages([]);
          setLoadError(
            (err as { message?: string })
              ?.message ||
              'Unable to load pending packages.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadPackages();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const selectedPackages = packages.filter(
    pkg => selectedIds.includes(pkg.id)
  );

  const unavailableIds = selectedIds.filter(
    selectedId =>
      !packages.some(pkg => pkg.id === selectedId)
  );

  const query = normalize(search);

  const filteredPackages = packages.filter(pkg =>
    [
      pkg.recipient_name,
      pkg.recipient_email,
      pkg.tracking_number,
      pkg.internal_tracking_number,
      pkg.carrier,
      pkg.carrier_type,
      pkg.building,
      pkg.room_number,
    ].some(item =>
      normalize(item).includes(query)
    )
  );

  function updateSelection(ids: string[]) {
    onChange(ids);

    onPackagesChange?.(
      packages.filter(pkg => ids.includes(pkg.id))
    );

    setSelectionError('');
  }

  function togglePackage(pkg: SelectablePackage) {
    if (disabled || loading || loadError) return;

    if (selectedIds.includes(pkg.id)) {
      updateSelection(
        selectedIds.filter(
          selectedId => selectedId !== pkg.id
        )
      );
      return;
    }

    if (unavailableIds.length > 0) {
      setSelectionError(
        'Clear unavailable packages before continuing.'
      );
      return;
    }

    const nextIds = multiple
      ? [...selectedIds, pkg.id]
      : [pkg.id];

    const nextPackages = packages.filter(
      item => nextIds.includes(item.id)
    );

    if (!sameAddressee(nextPackages)) {
      setSelectionError(
        'Please select packages for the same addressee only.'
      );
      return;
    }

    updateSelection(nextIds);
  }

  function refreshPackages() {
    updateSelection([]);
    setRefreshKey(previous => previous + 1);
  }

  if (!field.visible) return null;

  return (
    <div className="space-y-3">

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="font-semibold text-gray-900"
        >
          {field.field_label}

          {field.required && (
            <span className="text-red-600"> *</span>
          )}

          <span className="ml-2 text-sm text-gray-500">
            ({selectedIds.length} selected)
          </span>
        </label>

        <button
          type="button"
          onClick={refreshPackages}
          disabled={disabled || loading}
          className="text-sm font-semibold text-blue-700 underline disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      <input
        id={id}
        type="search"
        value={search}
        disabled={disabled}
        onChange={e => setSearch(e.target.value)}
        placeholder={
          field.placeholder ??
          'Search recipient, tracking number, carrier or building...'
        }
        className="w-full rounded-lg border border-gray-300 bg-white p-3 text-gray-900"
      />

      <div
        role="group"
        aria-label={field.field_label}
        aria-required={field.required}
        className="max-h-80 space-y-2 overflow-y-auto rounded-xl border border-gray-300 bg-gray-50 p-3"
      >
        {loading ? (
          <p className="p-3 text-sm text-gray-600">
            Loading pending packages...
          </p>
        ) : loadError ? (
          <p role="alert" className="p-3 text-sm text-red-700">
            {loadError}
          </p>
        ) : filteredPackages.length === 0 ? (
          <p className="p-3 text-center text-sm text-gray-600">
            No matching pending packages.
          </p>
        ) : (
          filteredPackages.map(pkg => {
            const checked =
              selectedIds.includes(pkg.id);

            return (
              <div
                key={pkg.id}
                className={`rounded-lg border p-3 ${
                  checked
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 bg-white'
                }`}
              >
                <label className="flex cursor-pointer items-start gap-3">

                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled || loading}
                    onChange={() => togglePackage(pkg)}
                    className="mt-1 h-5 w-5"
                  />

                  <div className="min-w-0 flex-1">

                    <p className="font-bold text-blue-950">
                      {pkg.recipient_name ||
                        'Unknown recipient'}
                    </p>

                    <p className="text-sm text-gray-700">
                      {pkg.building || 'Unknown building'}
                      {pkg.room_number
                        ? ` · Room ${pkg.room_number}`
                        : ''}
                    </p>

                    <p className="text-sm text-gray-700">
                      {pkg.carrier || 'Unknown carrier'}
                      {pkg.carrier_type
                        ? ` / ${pkg.carrier_type}`
                        : ''}
                    </p>

                    {pkg.tracking_number && (
                      <p className="break-all font-mono text-sm">
                        {pkg.tracking_number}
                      </p>
                    )}

                    {pkg.internal_tracking_number && (
                      <p className="break-all text-sm font-semibold text-blue-800">
                        Internal: {pkg.internal_tracking_number}
                      </p>
                    )}

                    {pkg.notes && (
                      <p className="mt-1 text-sm text-amber-800">
                        Note: {pkg.notes}
                      </p>
                    )}

                  </div>
                </label>

                {pkg.photo_url && (
                  <a
                    href={pkg.photo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-8 mt-2 inline-block text-sm text-blue-700 underline"
                  >
                    View package photo
                  </a>
                )}
              </div>
            );
          })
        )}
      </div>

      {selectedIds.length > 0 && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">

          <div className="flex items-center justify-between">

            <p className="font-semibold text-blue-950">
              {selectedIds.length} package(s) selected
            </p>

            <button
              type="button"
              disabled={disabled}
              onClick={() => updateSelection([])}
              className="text-sm text-red-700 underline"
            >
              Clear selection
            </button>

          </div>

          {selectedPackages[0] && (
            <div className="mt-2 text-sm text-blue-900">
              <p>
                Addressee: {selectedPackages[0].recipient_name}
              </p>

              <p>
                Email: {
                  selectedPackages.find(
                    pkg => pkg.recipient_email
                  )?.recipient_email || 'Not available'
                }
              </p>
            </div>
          )}
        </div>
      )}

      {!loading && !loadError &&
        unavailableIds.length > 0 && (
          <p role="alert" className="text-sm text-red-700">
            Some selected packages are no longer available.
            Clear your selection and try again.
          </p>
        )}

      {field.help_text && (
        <p className="text-xs text-gray-500">
          {field.help_text}
        </p>
      )}

      {(selectionError || error) && (
        <p role="alert" className="text-sm text-red-700">
          {selectionError || error}
        </p>
      )}

    </div>
  );
}