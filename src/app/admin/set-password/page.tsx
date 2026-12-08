
'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function SetPasswordPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);

  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let mounted = true;
    let requestId = 0;

    async function verifySession() {
      const currentRequest = ++requestId;

      try {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
          throw new Error(
            'This invitation or password reset link is invalid or expired.'
          );
        }

        const { data: roleData, error: roleError } =
          await supabase
            .from('user_roles')
            .select('role')
            .eq('user_id', data.user.id)
            .maybeSingle();

        if (roleError || roleData?.role !== 'manager') {
          throw new Error(
            'This account does not have manager permissions.'
          );
        }

        if (!mounted || currentRequest !== requestId) return;

        setEmail(data.user.email || '');
        setAuthorized(true);
        setErrorMessage('');

      } catch (error) {
        if (!mounted || currentRequest !== requestId) return;

        setAuthorized(false);

        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to verify your account.'
        );

      } finally {
        if (mounted && currentRequest === requestId) {
          setChecking(false);
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (
        event === 'INITIAL_SESSION' ||
        event === 'SIGNED_IN' ||
        event === 'PASSWORD_RECOVERY'
      ) {
        setTimeout(() => {
          if (mounted) void verifySession();
        }, 0);
      }

      if (event === 'SIGNED_OUT' && mounted) {
        requestId++;
        setAuthorized(false);
        setChecking(false);
      }
    });

    void verifySession();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (saving || !authorized) return;

    setErrorMessage('');

    if (password.length < 12) {
      setErrorMessage(
        'Your password must contain at least 12 characters.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSaving(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      setPassword('');
      setConfirmPassword('');
      setCompleted(true);

    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to update your password.'
      );

    } finally {
      setSaving(false);
    }
  }

  if (checking) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-sm text-gray-600 shadow">
          Verifying your account...
        </div>
      </main>
    );
  }

  if (completed) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">

        <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 shadow-lg space-y-4">

          <div className="rounded-lg border border-green-200 bg-green-50 p-4">

            <h1 className="text-lg font-bold text-green-800">
              Password Saved
            </h1>

            <p className="mt-1 text-sm text-green-700">
              Your manager account password has been
              successfully updated.
            </p>

          </div>

          <button
            type="button"
            onClick={() => router.replace('/admin')}
            className="w-full rounded-xl bg-gray-900 py-3 font-bold text-white hover:bg-black"
          >
            Continue to Manager Console
          </button>

        </div>

      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">

        <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 shadow-lg space-y-4">

          <h1 className="text-xl font-bold text-gray-900">
            Unable to Verify Account
          </h1>

          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {errorMessage ||
              'Your session is no longer available.'}
          </div>

          <p className="text-sm text-gray-600">
            Please request a new invitation or password
            reset link.
          </p>

          <button
            type="button"
            onClick={() => router.replace('/admin')}
            className="w-full rounded-xl bg-gray-900 py-3 font-bold text-white hover:bg-black"
          >
            Return to Sign In
          </button>

        </div>

      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">

      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 shadow-lg space-y-5"
      >

        <div>
          <h1 className="text-xl font-extrabold text-gray-900">
            Set Your Password
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Create a secure password for your mailroom
            manager account.
          </p>
        </div>

        {/* Verified Email */}
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">
            Manager Email
          </label>

          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm font-medium text-gray-700">
            {email}
          </div>
        </div>

        {/* New Password */}
        <div>
          <label
            htmlFor="new-password"
            className="mb-1 block text-sm font-semibold text-gray-700"
          >
            New Password
          </label>

          <input
            id="new-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={12}
            required
            disabled={saving}
            placeholder="Enter your new password"
            className="w-full rounded-lg border border-gray-300 p-3 focus:border-blue-600 focus:outline-none"
          />

          <p className="mt-1 text-xs text-gray-500">
            At least 12 characters.
          </p>
        </div>

        {/* Confirm Password */}
        <div>
          <label
            htmlFor="confirm-password"
            className="mb-1 block text-sm font-semibold text-gray-700"
          >
            Confirm Password
          </label>

          <input
            id="confirm-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) =>
              setConfirmPassword(e.target.value)
            }
            required
            disabled={saving}
            placeholder="Re-enter your password"
            className="w-full rounded-lg border border-gray-300 p-3 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(e) =>
              setShowPassword(e.target.checked)
            }
          />
          Show password
        </label>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        <button
          type="submit"
          disabled={
            saving ||
            !password ||
            !confirmPassword
          }
          className="w-full rounded-xl bg-gray-900 py-3 font-bold text-white hover:bg-black disabled:opacity-50"
        >
          {saving ? 'Saving Password...' : 'Save Password'}
        </button>

        <p className="text-center text-xs text-gray-500">
          Authorized mailroom managers only.
        </p>

      </form>

    </main>
  );
}
