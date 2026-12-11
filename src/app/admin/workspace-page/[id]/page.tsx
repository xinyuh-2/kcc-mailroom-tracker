'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  loadNavigation,
  type NavigationItem,
} from '@/lib/workspaceNavigation';
import PageBlocks from '@/components/workspace/PageBlocks';
import {
  readLayout,
  type Block,
} from '@/lib/workspaceLayout';

export default function WorkspacePage() {
  return (
    <Suspense fallback={<p className="p-6">Loading page…</p>}>
      <WorkspacePageContent />
    </Suspense>
  );
}

function WorkspacePageContent() {
  const { id } = useParams<{ id: string }>();

  const [blocks, setBlocks] = useState<Block[]>([]);
  const [page, setPage] = useState<NavigationItem | null>(null);
  const [message, setMessage] = useState('Loading page…');

  useEffect(() => {
    let live = true;

    setPage(null);
    setMessage('Loading page…');

    async function load() {
      try {
        const { data, error } = await supabase.rpc('is_manager');

        if (error || data !== true) {
          throw new Error('Manager access required');
        }

        const { items } = await loadNavigation();

        const p = items.find(
          (x) =>
            x.key === id &&
            x.visible &&
            x.kind &&
            x.sources?.length
        );

        if (!p) {
          throw new Error('Page unavailable');
        }

        const layout = await readLayout(p);

        if (live) {
          setBlocks(layout.blocks);
          setPage(p);
        }
      } catch (e) {
        if (live) {
          setMessage(
            e && typeof e === 'object' && 'message' in e
              ? String(e.message)
              : String(e)
          );
        }
      }
    }

    void load();

    return () => {
      live = false;
    };
  }, [id]);

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <a href="/admin" className="underline">
        Back to Manager Console
      </a>

      {!page ? (
        <p role="status">{message}</p>
      ) : (
        <>
          <h1 className="text-2xl font-bold my-4">
            {page.label}
          </h1>

          <PageBlocks
            blocks={blocks}
            sources={page.sources ?? []}
          />
        </>
      )}
    </main>
  );
}
