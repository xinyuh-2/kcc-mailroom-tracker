'use client';

import { useId, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { DynamicFieldProps } from './DynamicField';

export interface DynamicMediaFieldProps extends DynamicFieldProps {
  getSubmissionId: () => string;
  onBusyChange?: (busy: boolean) => void;
}

export default function DynamicMediaField({ field, value, onChange, error, disabled = false, getSubmissionId, onBusyChange }: DynamicMediaFieldProps) {
  const id = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lock = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const paths = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  const signature = field.field_type === 'signature';
  const configured = Number(field.settings.max_files ?? 4);
  const max = signature ? 1 : Math.min(10, Math.max(1, Number.isFinite(configured) ? Math.floor(configured) : 4));
  const allowed = signature ? ['image/png'] : ['image/jpeg', 'image/png', 'image/webp', ...(field.field_type === 'file' ? ['application/pdf'] : [])];
  const blocked = disabled || busy;

  async function upload(files: File[]) {
    if (disabled || lock.current || !files.length) return;
    setMessage('');
    if (paths.length + files.length > max) { setMessage(`Maximum ${max} attachment(s).`); return; }
    if (files.some(f => !allowed.includes(f.type) || f.size === 0 || f.size > 10 * 1024 * 1024)) { setMessage('Unsupported file type or file exceeds 10 MB.'); return; }
    lock.current = true;
    setBusy(true);
    onBusyChange?.(true);
    const uploaded: string[] = [];
    try {
      const { data } = await supabase.auth.getSession();
      const ownerFolder = data.session?.user.id ?? 'anonymous';
      const submissionId = getSubmissionId();
      if (!/^[a-zA-Z0-9_-]+$/.test(field.field_key)) throw new Error('Invalid field key.');
      for (const file of files) {
        const extension = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'pdf';
        const path = `${ownerFolder}/${submissionId}/${field.field_key}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from('custom-form-media').upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        uploaded.push(path);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : typeof err === 'object' && err !== null && 'message' in err ? String(err.message) : 'Upload failed.');
    } finally {
      if (uploaded.length) onChange([...paths, ...uploaded]);
      lock.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  function clearCanvas() {
    const c = canvas.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    drawing.current = false;
    setHasInk(false);
  }

  if (!field.visible) return null;
  return <div className="space-y-2"><label
  htmlFor={id}
  className="block text-base font-bold text-gray-900 mb-1.5"
>
    {field.field_label}{field.required && <span className="text-red-600"> *</span>}</label>
    {signature && paths.length === 0 ? <>
      <canvas id={id} ref={canvas} width={600} height={200} aria-label={field.field_label} className="w-full rounded-lg border border-gray-400 bg-white touch-none"
        onPointerDown={e => { if (blocked) return; const c = e.currentTarget; const r = c.getBoundingClientRect(); const ctx = c.getContext('2d'); if (!ctx) return; c.setPointerCapture(e.pointerId); drawing.current = true; ctx.strokeStyle = '#111827'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo((e.clientX-r.left)*c.width/r.width, (e.clientY-r.top)*c.height/r.height); }}
        onPointerMove={e => { if (!drawing.current || blocked) return; const c = e.currentTarget; const r = c.getBoundingClientRect(); const ctx = c.getContext('2d'); if (!ctx) return; ctx.lineTo((e.clientX-r.left)*c.width/r.width, (e.clientY-r.top)*c.height/r.height); ctx.stroke(); setHasInk(true); }}
        onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} onLostPointerCapture={() => { drawing.current = false; }} />
      <div className="flex gap-2"><button type="button" disabled={blocked} onClick={clearCanvas} className="rounded border px-3 py-2">Clear</button><button type="button" disabled={blocked || !hasInk} className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50" onClick={() => { canvas.current?.toBlob(blob => { if (blob) void upload([new File([blob], 'signature.png', { type: 'image/png' })]); else setMessage('Could not capture signature.'); }, 'image/png'); }}>Save signature</button></div>
    </> : !signature && paths.length < max ? <input id={id} type="file" accept={allowed.join(',')} multiple={max-paths.length > 1} disabled={blocked} onChange={e => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void upload(files); }} className="block w-full min-w-0 text-base font-semibold text-gray-800 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-bold file:bg-blue-100 file:text-blue-900 hover:file:bg-blue-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" /> : null}
   
{paths.map((path, index) => (
  <div
    key={path}
    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-gray-300 bg-gray-50 p-3 shadow-sm"
  >
    <span className="text-sm font-bold text-gray-700">
      {signature
        ? 'Signature saved'
        : `${field.field_type === 'photo' ? 'Photo' : 'Attachment'} ${index + 1} (${path.split('.').pop()?.toUpperCase()})`}
    </span>

    <button
      type="button"
      disabled={blocked}
      className="text-xs font-bold text-red-700 hover:text-red-900 underline disabled:opacity-50"
      onClick={() => {
        onChange(paths.filter(p => p !== path));
        setHasInk(false);
      }}
    >
      Remove
    </button>
  </div>
))}

    <p className="text-xs text-gray-500">{paths.length}/{max} saved. Maximum 10 MB per file.</p>
    {busy && <p role="status">Uploading…</p>}
    {field.help_text && <p className="text-xs text-gray-500">{field.help_text}</p>}
    {(message || error) && <p role="alert" className="text-sm text-red-600">{message || error}</p>}
  </div>;
}
