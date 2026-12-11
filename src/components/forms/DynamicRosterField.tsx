'use client';

import { useEffect, useId, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { DynamicFieldProps } from './DynamicField';

type RosterEntry = { id: string; name: string; position?: string };

export default function DynamicRosterField({ field, value, onChange, error, disabled = false }: DynamicFieldProps) {
  const id = useId();
  const isGuard = field.field_type === 'security_guard_selector';
  const supported = isGuard || field.field_type === 'staff_selector';
  const [entries, setEntries] = useState<RosterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!supported || !field.visible) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      // Retain the last loaded roster during a network refresh.
      try {
        const result = isGuard
          ? await supabase.from('security_guards').select('id,name').eq('active', true).order('name')
          : await supabase.from('mailroom_staff').select('id,name,position').eq('active', true).order('name');
        if (result.error) throw result.error;
        if (!cancelled) setEntries((result.data ?? []) as RosterEntry[]);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Unable to load the roster.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [isGuard, supported, field.visible, revision]);

  if (!supported || !field.visible) return null;
  const selected = typeof value === 'string' ? value : '';
  const unavailable = !loading && !loadError && !!selected && !entries.some(entry => entry.id === selected);
  const message = error || loadError || (unavailable ? 'This selection is no longer active. Choose another person.' : null);

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {field.field_label}{field.required && <span className="text-red-600"> *</span>}
      </label>
      <div className="flex items-center gap-2">
        <select id={id} value={selected} required={field.required}
          disabled={disabled || loading || !!loadError}
          aria-invalid={!!message} aria-describedby={`${id}-description`}
          onChange={event => onChange(event.target.value || null)}
          className={`min-w-0 flex-1 rounded-lg border bg-white px-3 py-2 text-gray-900 disabled:opacity-60 ${message ? 'border-red-500' : 'border-gray-300'}`}>
          <option value="">{loading ? 'Loading roster...' : field.placeholder || (isGuard ? 'Select security guard' : 'Select staff member')}</option>
          {selected && !entries.some(entry => entry.id === selected) && <option value={selected} disabled>Unavailable selection</option>}
          {entries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}{entry.position ? ` — ${entry.position}` : ''}</option>)}
        </select>
        <button type="button" disabled={disabled || loading} onClick={() => setRevision(n => n + 1)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-60">Refresh</button>
      </div>
      <div id={`${id}-description`}>
        {field.help_text && <p className="text-xs text-gray-500">{field.help_text}</p>}
        {!loading && !loadError && !entries.length && <p className="text-sm text-gray-500">No active roster members. Contact a manager.</p>}
        {message && <p role="alert" className="text-sm text-red-600">{message}</p>}
      </div>
    </div>
  );
}
