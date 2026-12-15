
'use client';

import Link from 'next/link';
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

  async function handleSubmit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    setLoading(true);
    setErrorMessage('');

    try {
      // Authenticate the user
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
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
        await supabase.auth.signOut({scope:'local'});

        throw new Error(
          'Your account needs manager access. Contact your mailroom administrator.'
        );
      }

      // Unlock manager dashboard
      setPassword('');
      onUnlock();

    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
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
            Manager sign-in
          </h1>

          <p className="text-sm font-semibold text-gray-600">
            Sign in with your authorized manager account.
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
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            disabled={loading}
            required
            className="w-full p-3 text-base border-2 border-gray-300 rounded-lg font-semibold focus:border-blue-600 focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* Error Message */}

        {errorMessage && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm font-semibold text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {/* Login Button */}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white py-3 rounded-xl font-bold text-base"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>

        <p className="text-xs text-center text-gray-500">
          New to KCC Mailroom?{' '}
          <Link href="/admin/register" className="font-semibold text-blue-700 hover:underline">Create an account</Link>
        </p>

      </form>

    </main>
  );
}
