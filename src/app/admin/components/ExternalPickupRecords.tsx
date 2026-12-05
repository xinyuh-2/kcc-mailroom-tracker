
'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface ExternalPickupRecord {
  id: string;
  addressee_name: string | null;
  department: string | null;
  building: string | null;
  room_number: string | null;
  email: string | null;
  signature_url: string | null;
  picked_up_at: string;
}

export default function ExternalPickupRecords() {
  const [records, setRecords] = useState<ExternalPickupRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [signatureLoading, setSignatureLoading] = useState(false);

  async function loadRecords() {
    setLoading(true);
    setError('');

    try {
      const { data, error } = await supabase
        .from('external_pickups')
        .select('*')
        .order('picked_up_at', { ascending: false });

      if (error) throw error;

      setRecords(data || []);
    } catch (err) {
      setRecords([]);
      setError(
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            'Unable to load pickup records.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRecords();
  }, []);

  async function viewSignature(path: string) {
    setSignatureLoading(true);
    setSignature(null);
    setError('');

    try {
      const { data, error } = await supabase.storage
        .from('external-pickup-signatures')
        .createSignedUrl(path, 60);

      if (error) throw error;

      setSignature(data.signedUrl);
    } catch (err) {
      setError(
        (err as { message?: string })?.message ||
        'Unable to load signature.'
      );
    } finally {
      setSignatureLoading(false);
    }
  }

  const filteredRecords = records.filter((record) => {
    const query = search.trim().toLowerCase();

    return [
      record.addressee_name,
      record.department,
      record.building,
      record.room_number,
      record.email,
    ].some((value) =>
      (value || '').toLowerCase().includes(query)
    );
  });

  function formatDate(value: string) {
    return new Date(value).toLocaleString('en-US', {
      timeZone: 'Pacific/Honolulu',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }) + ' HST';
  }

  return (
    <div className="space-y-4 text-gray-900">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">
            External Pickup Records
          </h2>

          <p className="text-sm text-gray-500">
            {records.length} total pickup records
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRecords()}
          disabled={loading}
          className="rounded-lg border bg-white px-4 py-2 text-sm font-bold disabled:opacity-50"
        >
          {loading ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      {/* Search */}
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search name, department, building, room or email..."
        className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm"
      />

      <p className="text-xs text-gray-500">
        Showing {filteredRecords.length} of {records.length} records
      </p>

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Records Table */}
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-left text-sm">

          <thead className="border-b bg-slate-100">
            <tr>
              {[
                'Date & Time',
                'Addressee',
                'Department',
                'Building',
                'Room',
                'Email',
                'Signature',
              ].map((heading) => (
                <th
                  key={heading}
                  className="whitespace-nowrap px-4 py-3 font-bold"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="p-8 text-center text-gray-500"
                >
                  Loading pickup records...
                </td>
              </tr>
            ) : filteredRecords.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="p-8 text-center text-gray-500"
                >
                  No pickup records found.
                </td>
              </tr>
            ) : (
              filteredRecords.map((record) => (
                <tr
                  key={record.id}
                  className="border-b last:border-b-0 hover:bg-gray-50"
                >
                  <td className="whitespace-nowrap px-4 py-3">
                    {formatDate(record.picked_up_at)}
                  </td>

                  <td className="px-4 py-3 font-semibold">
                    {record.addressee_name || '—'}
                  </td>

                  <td className="px-4 py-3">
                    {record.department || '—'}
                  </td>

                  <td className="px-4 py-3">
                    {record.building || '—'}
                  </td>

                  <td className="px-4 py-3">
                    {record.room_number || '—'}
                  </td>

                  <td className="px-4 py-3">
                    {record.email || '—'}
                  </td>

                  <td className="px-4 py-3">
                    {record.signature_url ? (
                      <button
                        type="button"
                        disabled={signatureLoading}
                        onClick={() =>
                          void viewSignature(record.signature_url!)
                        }
                        className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                      >
                        View Signature
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400">
                        Not provided
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Signature Modal */}
      {signature && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pickup signature"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">

            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">
                Pickup Signature
              </h3>

              <button
                type="button"
                onClick={() => setSignature(null)}
                className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-bold"
              >
                Close
              </button>
            </div>

            <img
              src={signature}
              alt="External pickup signature"
              className="max-h-80 w-full rounded-lg border bg-white object-contain"
            />

            <p className="mt-3 text-xs text-gray-500">
              Secure temporary signature link.
            </p>

          </div>
        </div>
      )}

    </div>
  );
}
