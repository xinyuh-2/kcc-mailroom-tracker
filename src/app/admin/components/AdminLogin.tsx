
'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '@/lib/supabase';

interface AdminLoginProps {
  onUnlock: () => void;
}

export default function AdminLogin({
  onUnlock,
}: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [resetMode, setResetMode] = useState(false);

  function switchMode() {
    setResetMode((previous) => !previous);
    setPassword('');
    setErrorMessage('');
    setSuccessMessage('');
  }

  async function handleSubmit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (loading) return;

    setLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const normalizedEmail = email.trim().toLowerCase();

      if (resetMode) {
        const { error } =
          await supabase.auth.resetPasswordForEmail(
            normalizedEmail,
            {
              redirectTo:
                `${window.location.origin}/admin/set-password`,
            }
          );

        if (error) throw error;

        setSuccessMessage(
          'If an account exists for this email, a password reset link will be sent. Please check your inbox.'
        );

        return;
      }

      // Authenticate the user
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

      if (error) {
        throw new Error(error.message);
      }

      if (!data.user) {
        throw new Error('Unable to verify your account.');
      }

      // Verify manager permissions
      const {
        data: roleData,
        error: roleError,
      } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', data.user.id)
        .maybeSingle();

      if (roleError || roleData?.role !== 'manager') {
        await supabase.auth.signOut({
          scope: 'local',
        });

        throw new Error(
          'Access denied. Manager permissions are required.'
        );
      }

      // Unlock manager dashboard
      setPassword('');
      onUnlock();

    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : resetMode
            ? 'Unable to request a password reset.'
            : 'Unable to sign in. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">

      <form
        onSubmit={handleSubmit}
        className="bg-white p-7 rounded-2xl shadow-lg border border-gray-200 max-w-sm w-full space-y-4"
      >

        <div className="space-y-1">

          <h1 className="text-xl font-extrabold text-gray-900">
            {resetMode
              ? 'Reset Your Password'
              : 'Manager Admin Access'}
          </h1>

          <p className="text-sm font-semibold text-gray-600">
            {resetMode
              ? 'Enter your manager email to receive a password reset link.'
              : 'Sign in with your authorized manager account.'}
          </p>

        </div>

        {/* Email */}
        <div>

          <label
            htmlFor="manager-email"
            className="block text-sm font-bold text-gray-700 mb-1"
          >
            Email Address
          </label>

          <input
            id="manager-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email"
            disabled={loading}
            required
            className="w-full p-3 text-base border-2 border-gray-300 rounded-lg font-semibold focus:border-blue-600 focus:outline-none disabled:opacity-50"
          />

        </div>

        {/* Password */}
        {!resetMode && (
          <div>

            <label
              htmlFor="manager-password"
              className="block text-sm font-bold text-gray-700 mb-1"
            >
              Password
            </label>

            <input
              id="manager-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) =>
                setPassword(e.target.value)
              }
              placeholder="Enter your password"
              disabled={loading}
              required
              className="w-full p-3 text-base border-2 border-gray-300 rounded-lg font-semibold focus:border-blue-600 focus:outline-none disabled:opacity-50"
            />

            <div className="mt-2 flex justify-end">

              <button
                type="button"
                onClick={switchMode}
                disabled={loading}
                className="text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50"
              >
                Forgot Password?
              </button>

            </div>

          </div>
        )}

        {/* Error Message */}
        {errorMessage && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm font-semibold text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {/* Success Message */}
        {successMessage && (
          <div
            role="status"
            className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm font-semibold text-green-700"
          >
            {successMessage}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-gray-900 hover:bg-black disabled:opacity-50 text-white py-3 rounded-xl font-bold text-base"
        >
          {loading
            ? resetMode
              ? 'Sending Reset Link...'
              : 'Signing in...'
            : resetMode
              ? 'Send Reset Link'
              : 'Sign In'}
        </button>

        {/* Return to Sign In */}
        {resetMode && (
          <button
            type="button"
            onClick={switchMode}
            disabled={loading}
            className="w-full text-sm font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-50"
          >
            Back to Sign In
          </button>
        )}

        <p className="text-xs text-center text-gray-500">
          Authorized mailroom managers only.
        </p>

      </form>

    </main>
  );
}
