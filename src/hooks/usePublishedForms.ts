'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface PublishedForm {
  form_key: string;
  form_name: string;
  description: string | null;
  version: number;
}

export function usePublishedForms() {
  const [forms, setForms] = useState<PublishedForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        'list_published_forms'
      );

      if (rpcError) throw rpcError;

      setForms((data ?? []) as PublishedForm[]);
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String(err.message)
          : 'Unable to load published forms.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();

    const handleRefresh = () => {
      void refresh();
    };

    window.addEventListener('online', handleRefresh);
    window.addEventListener('focus', handleRefresh);

    return () => {
      window.removeEventListener('online', handleRefresh);
      window.removeEventListener('focus', handleRefresh);
    };
  }, [refresh]);

  return {
    forms,
    loading,
    error,
    refresh,
  };
}