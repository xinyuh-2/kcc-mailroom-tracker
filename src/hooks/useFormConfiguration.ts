'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { FormKey, FormConfiguration, FormField } from '@/types/formConfig';

export function useFormConfiguration(formKey: FormKey) {
  const [snapshot, setSnapshot] = useState<FormConfiguration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(() => setRefreshVersion(v => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const { data, error: rpcError } = await supabase.rpc(
          'get_published_form_configuration', { p_form_key: formKey }
        );
        if (rpcError) throw rpcError;
        if (!data || data.form_key !== formKey || !data.enabled ||
            !Number.isInteger(data.version) || !Array.isArray(data.sections) ||
            !data.sections.every((s: { fields?: unknown }) => Array.isArray(s?.fields))) {
          throw new Error('No valid published form configuration is available.');
        }
        if (!cancelled) setSnapshot(data as FormConfiguration);
      } catch (err) {
        if (!cancelled) {
          setSnapshot(null);
          setError(err && typeof err === 'object' && 'message' in err
            ? String(err.message) : 'Unable to load form configuration.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [formKey, refreshVersion]);

  useEffect(() => {
    // Retry an initial failed load when connectivity returns, but never
    // reload an already-open form: loading would unmount its live draft.
    if (snapshot?.form_key === formKey || loading) return;
    window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  }, [refresh, snapshot, formKey, loading]);

  const configuration = snapshot?.form_key === formKey ? snapshot : null;
  const sections = useMemo(() => (configuration?.sections ?? [])
    .filter(s => s.visible)
    .sort((a, b) => a.display_order - b.display_order)
    .map(s => ({ ...s, fields: s.fields.filter(f => f.visible)
      .sort((a, b) => a.display_order - b.display_order) })), [configuration]);
  const fieldMap = useMemo(() => new Map<string, FormField>(
    (configuration?.sections ?? []).flatMap(s => s.fields.map(f => [f.field_key, f] as const))
  ), [configuration]);
  const getField = (key: string) => fieldMap.get(key);
  const getLabel = (key: string, fallback = key) => getField(key)?.field_label ?? fallback;
  const getOptions = (key: string) => (getField(key)?.options ?? [])
    .filter(o => o.active).sort((a, b) => a.display_order - b.display_order);
  const isVisible = (key: string, fallback = true) => getField(key)
    ? sections.some(s => s.fields.some(f => f.field_key === key)) : fallback;
  const isRequired = (key: string, fallback = false) => getField(key)?.required ?? fallback;

  return { configuration, loading, error, refresh, sections, visibleSections: sections,
    fieldMap, getField, getLabel, getOptions, isVisible, isRequired,
    isConfigured: configuration !== null, version: configuration?.version ?? null };
}
