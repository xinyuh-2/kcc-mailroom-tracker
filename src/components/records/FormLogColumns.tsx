'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { RegistrySource } from '@/lib/dataSourceRegistry';
import { sourceTarget } from '@/lib/logSourceFields';
import { loadColumns, type Column } from './RecordColumns';

export default function FormLogColumns({ source, onSaved }: { source: RegistrySource; onSaved?: () => void }) {
  const [columns, setColumns] = useState<Column[]>([]);
  const [saved, setSaved] = useState<Column[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let live = true;
    loadColumns().then(result => {
      if (live) { setColumns(result); setSaved(result); }
    }).catch(error => {
      if (live) setMessage(error.message || 'Could not load Main Log columns.');
    }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, []);

  function toggle(target: string, label: string, visible: boolean) {
    setMessage('');
    setColumns(old => {
      if (!old.some(c => c.target === target)) {
        return [...old, { id: crypto.randomUUID(), label: source.label + ' · ' + label, target, visible }];
      }
      return old.map(c => c.target === target ? { ...c, visible } : c);
    });
  }

  async function publish() {
    setBusy(true);
    try {
      const current = await loadColumns();
      if (JSON.stringify(current) !== JSON.stringify(saved)) {
        throw new Error('Main Log changed. Refresh and review the new columns before publishing.');
      }
      const { error } = await supabase.from('workspace_record_layout').upsert({ id: 'manager_records', columns });
      if (error) throw error;
      setSaved(columns);
      onSaved?.();
      setMessage('Published. Open Main Log to see the updated columns.');
    } catch (error) {
      setMessage((error as {message?:string}).message || 'Could not publish columns.');
    } finally { setBusy(false); }
  }

  const invalid = columns.length > 40 || !columns.some(c => c.visible);
  return <fieldset disabled={busy || !saved.length} className="space-y-3 rounded border p-3">
    <legend className="font-semibold">Show on Main Log</legend>
    <p className="text-sm">Choose columns for {source.label}. Hiding a column keeps its saved values and the full PDF report intact.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {source.fields.map(f => {
        const target = sourceTarget(source.id, f.field_key);
        const existing = columns.filter(c => c.target === target);
        return <label key={target} className="flex items-center gap-2">
          <input type="checkbox" checked={existing.some(c => c.visible)}
            disabled={!existing.length && columns.length >= 40}
            onChange={e => toggle(target, f.field_label, e.target.checked)}/>
          <span>{f.field_label} <small className="text-slate-500">{f.section}{!f.visible && ' (hidden on form)'}</small></span>
        </label>;
      })}
    </div>
    <button type="button" className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50"
      disabled={invalid || columns === saved} onClick={publish}>Publish Main Log columns</button>
    <p className="text-xs">{columns.length} of 40 columns configured. Use Main Log → Columns to rename, reorder or remove columns.</p>
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
