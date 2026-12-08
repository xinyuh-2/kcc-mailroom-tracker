'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '@/lib/supabase';

interface ManagerAccount {
  id: string;
  email: string;
  role: string;
  created_at: string;
  last_sign_in_at: string | null;
  status: 'Active' | 'Invited';
  is_current_user: boolean;
}

function formatDate(value: string | null) {
  if (!value) return 'Never';

  return new Date(value).toLocaleString('en-US', {
    timeZone: 'Pacific/Honolulu',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

async function getAuthHeaders() {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new Error('Please sign in again.');
  }

  return {
    Authorization: `Bearer ${data.session.access_token}`,
    'Content-Type': 'application/json',
  };
}

export default function ManagerAccountsTab() {
  const [accounts, setAccounts] = useState<ManagerAccount[]>([]);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');

    try {
      const headers = await getAuthHeaders();

      const response = await fetch('/api/manager-accounts', {
        method: 'GET',
        headers,
        cache: 'no-store',
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Unable to load manager accounts.'
        );
      }

      setAccounts(result.accounts || []);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load manager accounts.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  async function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (inviting) return;

    setErrorMessage('');
    setSuccessMessage('');

    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@hawaii\.edu$/i.test(normalizedEmail)) {
      setErrorMessage(
        'Please enter a valid @hawaii.edu email address.'
      );
      return;
    }

    if (
      accounts.some(
        (account) =>
          account.email.toLowerCase() === normalizedEmail
      )
    ) {
      setErrorMessage(
        'This email already has a manager account.'
      );
      return;
    }

    const confirmed = window.confirm(
      `Invite ${normalizedEmail} as a mailroom manager?\n\n` +
      'This account will receive full manager permissions.'
    );

    if (!confirmed) return;

    setInviting(true);

    try {
      const headers = await getAuthHeaders();

      const response = await fetch('/api/manager-accounts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: normalizedEmail,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Unable to send invitation.'
        );
      }

      setSuccessMessage(
        result.message || 'Invitation sent successfully.'
      );

      setEmail('');

      await loadAccounts();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to send invitation.'
      );
    } finally {
      setInviting(false);
    }
  }

  const activeCount = accounts.filter(
    (account) => account.status === 'Active'
  ).length;

  const invitedCount = accounts.filter(
    (account) => account.status === 'Invited'
  ).length;

  return (
    <div className="space-y-5">

      {/* Page Header */}
      <div className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="text-xl font-bold text-gray-900">
          Manager Accounts
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Manage authorized access to the mailroom manager console.
        </p>
      </div>

      {/* Account Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-sm font-medium text-gray-500">
            Total Managers
          </p>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {loading ? '—' : accounts.length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-sm font-medium text-gray-500">
            Active Accounts
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {loading ? '—' : activeCount}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-sm font-medium text-gray-500">
            Pending Invitations
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {loading ? '—' : invitedCount}
          </p>
        </div>

      </div>

      {/* Error Message */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {/* Success Message */}
      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
        >
          {successMessage}
        </div>
      )}

      {/* Invite Manager */}
      <section className="rounded-xl border border-gray-200 bg-white p-5">

        <h3 className="text-base font-bold text-gray-900">
          Invite a New Manager
        </h3>

        <p className="mt-1 text-sm text-gray-500">
          Send an email invitation to an authorized University
          of Hawaii employee.
        </p>

        <form
          onSubmit={handleInvite}
          className="mt-4 space-y-3"
        >

          <label
            htmlFor="invite-manager-email"
            className="block text-sm font-semibold text-gray-700"
          >
            University Email Address
          </label>

          <div className="flex flex-col gap-3 sm:flex-row">

            <input
              id="invite-manager-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@hawaii.edu"
              autoComplete="off"
              required
              disabled={inviting}
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-600 focus:outline-none disabled:opacity-50"
            />

            <button
              type="submit"
              disabled={inviting || !email.trim()}
              className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {inviting ? 'Sending...' : 'Send Invitation'}
            </button>

          </div>

          <p className="text-xs text-gray-500">
            Only @hawaii.edu email addresses are accepted.
          </p>

        </form>

        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Invited managers receive full access to package records,
          form configuration, data retention, and account management.
          Only invite authorized personnel.
        </div>

      </section>

      {/* Existing Accounts */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">

        <div className="flex items-center justify-between gap-3 border-b border-gray-200 p-5">

          <div>
            <h3 className="text-base font-bold text-gray-900">
              Existing Manager Accounts
            </h3>

            <p className="mt-1 text-sm text-gray-500">
              Authorized managers and pending invitations.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadAccounts()}
            disabled={loading || inviting}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Refresh
          </button>

        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-gray-500">
            Loading manager accounts...
          </div>
        ) : accounts.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            {errorMessage
              ? 'Manager accounts could not be loaded.'
              : 'No manager accounts found.'}
          </div>
        ) : (
          <div className="overflow-x-auto">

            <table className="w-full text-left text-sm">

              <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">
                    Email Address
                  </th>
                  <th className="px-5 py-3 font-semibold">
                    Role
                  </th>
                  <th className="px-5 py-3 font-semibold">
                    Status
                  </th>
                  <th className="px-5 py-3 font-semibold">
                    Date Added
                  </th>
                  <th className="px-5 py-3 font-semibold">
                    Last Sign-in
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">

                {accounts.map((account) => (
                  <tr
                    key={account.id}
                    className="hover:bg-gray-50"
                  >

                    <td className="px-5 py-4">
                      <div className="font-semibold text-gray-900">
                        {account.email}
                      </div>

                      {account.is_current_user && (
                        <span className="text-xs text-blue-600">
                          Your account
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-gray-700">
                      Manager
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
                          account.status === 'Active'
                            ? 'bg-green-50 text-green-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {account.status}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                      {formatDate(account.created_at)}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                      {formatDate(account.last_sign_in_at)}
                    </td>

                  </tr>
                ))}

              </tbody>

            </table>

          </div>
        )}

        <div className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
          All timestamps are displayed in Hawaii Standard Time.
        </div>

      </section>

    </div>
  );
}
