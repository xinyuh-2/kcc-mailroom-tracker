
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { uploadWorkflowMedia } from '@/components/forms/workflows/media';
import type { DynamicFieldProps } from './DynamicField';
import CompanionCamera from './CompanionCamera';
import type { CameraSession } from '@/lib/companionCamera';

export interface DynamicMediaFieldProps
  extends DynamicFieldProps {
  formKey?: string;
  engine?: 'legacy' | 'universal';
  getSubmissionId: () => string;
  onBusyChange?: (busy: boolean) => void;
  companion?: {
    session: CameraSession | null;
    onSession: (s: CameraSession | null) => void;
    draftKey: string;
    ready: boolean;
    canAccept: () => boolean;
  };
}

export default function DynamicMediaField({
  field,
  value,
  onChange,
  error,
  disabled = false,
  formKey = '',
  engine = 'legacy',
  getSubmissionId,
  onBusyChange,
  companion,
}: DynamicMediaFieldProps) {
  const id = useId();

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const lock = useRef(false);
  const mounted = useRef(true);

  const [busy, setBusy] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const signature = field.field_type === 'signature';

  const paths = Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === 'string'
      )
    : [];

  const configuredMax = Number(
    field.settings?.max_files ?? 4
  );

  const max = signature
    ? 1
    : Number.isFinite(configuredMax)
      ? Math.max(1, Math.min(10, Math.floor(configuredMax)))
      : 4;

  const allowed = signature
    ? ['image/png']
    : field.field_type === 'file'
      ? [
          'image/jpeg',
          'image/png',
          'image/webp',
          'application/pdf',
        ]
      : [
          'image/jpeg',
          'image/png',
          'image/webp',
        ];

  const blocked = disabled || busy;

  function beginUpload() {
    if (disabled || lock.current) return false;

    lock.current = true;
    setBusy(true);
    setMessage('');
    onBusyChange?.(true);

    return true;
  }

  function finishUpload() {
    lock.current = false;

    if (mounted.current) {
      setBusy(false);
    }

    onBusyChange?.(false);
  }

  async function uploadFiles(files: File[]) {
    if (!files.length) return;

    if (paths.length + files.length > max) {
      throw new Error(
        `Maximum ${max} attachment(s).`
      );
    }

    if (
      files.some(
        file =>
          !allowed.includes(file.type) ||
          file.size === 0 ||
          file.size > 10 * 1024 * 1024
      )
    ) {
      throw new Error(
        'Unsupported file type or file exceeds 10 MB.'
      );
    }

    const uploaded: string[] = [];

    try {
      const submissionId = getSubmissionId();

      for (const file of files) {
        if (!mounted.current) break;

        const result = await uploadWorkflowMedia(
          file,
          {
            engine,
            formKey,
            fieldKey: field.field_key,
            fieldType: field.field_type,
            isSystem: field.is_system,
            submissionId,
          }
        );

        uploaded.push(result);
      }
    } finally {
      if (mounted.current && uploaded.length) {
        onChange([...paths, ...uploaded]);
      }
    }
  }

  function showError(err: unknown) {
    if (!mounted.current) return;

    setMessage(
      err instanceof Error
        ? err.message
        : typeof err === 'object' &&
            err !== null &&
            'message' in err
          ? String(err.message)
          : 'Upload failed.'
    );
  }

  async function upload(files: File[]) {
    if (!files.length || !beginUpload()) return;

    try {
      await uploadFiles(files);
    } catch (err) {
      showError(err);
    } finally {
      finishUpload();
    }
  }

  async function receiveCompanionPhoto(file: File) {
    if (
      !mounted.current ||
      !companion?.canAccept() ||
      paths.length >= max ||
      !beginUpload()
    ) {
      throw new Error('Intake is busy or the photo limit is reached.');
    }

    try {
      await uploadFiles([file]);

      if (!mounted.current) {
        throw new Error('Intake draft closed.');
      }
    } finally {
      finishUpload();
    }
  }

  async function saveSignature() {
    const c = canvas.current;

    if (
      !c ||
      !hasInk ||
      paths.length > 0 ||
      !beginUpload()
    ) {
      return;
    }

    drawing.current = false;

    try {
      const blob = await new Promise<Blob>(
        (resolve, reject) => {
          c.toBlob(
            result => {
              if (result) {
                resolve(result);
              } else {
                reject(
                  new Error(
                    'Could not capture signature.'
                  )
                );
              }
            },
            'image/png'
          );
        }
      );

      if (!mounted.current) return;

      const file = new File(
        [blob],
        'signature.png',
        { type: 'image/png' }
      );

      await uploadFiles([file]);
    } catch (err) {
      showError(err);
    } finally {
      finishUpload();
    }
  }

  function clearCanvas() {
    if (lock.current) return;

    const c = canvas.current;

    if (c) {
      c.getContext('2d')?.clearRect(
        0,
        0,
        c.width,
        c.height
      );
    }

    drawing.current = false;
    setHasInk(false);
    setMessage('');
  }

  if (!field.visible) return null;

  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="block text-sm font-medium"
      >
        {field.field_label}

        {field.required && (
          <span className="text-red-600"> *</span>
        )}
      </label>

      {signature && paths.length === 0 ? (
        <>
          <canvas
            id={id}
            ref={canvas}
            width={600}
            height={200}
            aria-label={field.field_label}
            className="w-full rounded-lg border border-gray-400 bg-white touch-none"
            onPointerDown={e => {
              if (blocked || lock.current) return;

              const c = e.currentTarget;
              const r = c.getBoundingClientRect();
              const ctx = c.getContext('2d');

              if (!ctx || !r.width || !r.height) return;

              c.setPointerCapture(e.pointerId);

              drawing.current = true;

              ctx.strokeStyle = '#111827';
              ctx.lineWidth = 3;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';

              ctx.beginPath();

              ctx.moveTo(
                (e.clientX - r.left) *
                  c.width / r.width,
                (e.clientY - r.top) *
                  c.height / r.height
              );
            }}
            onPointerMove={e => {
              if (
                !drawing.current ||
                blocked ||
                lock.current
              ) {
                return;
              }

              const c = e.currentTarget;
              const r = c.getBoundingClientRect();
              const ctx = c.getContext('2d');

              if (!ctx || !r.width || !r.height) return;

              ctx.lineTo(
                (e.clientX - r.left) *
                  c.width / r.width,
                (e.clientY - r.top) *
                  c.height / r.height
              );

              ctx.stroke();
              setHasInk(true);
            }}
            onPointerUp={() => {
              drawing.current = false;
            }}
            onPointerCancel={() => {
              drawing.current = false;
            }}
            onLostPointerCapture={() => {
              drawing.current = false;
            }}
          />

          <div className="flex gap-2">
            <button
              type="button"
              disabled={blocked}
              onClick={clearCanvas}
              className="rounded border px-3 py-2 disabled:opacity-50"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={blocked || !hasInk}
              onClick={() => void saveSignature()}
              className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50"
            >
              {busy
                ? 'Saving signature...'
                : 'Save signature'}
            </button>
          </div>
        </>
      ) : !signature && paths.length < max ? (
        <div>
          <label
            htmlFor={id}
            className={`flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400 bg-slate-50 p-4 text-center text-blue-800 focus-within:ring-2 focus-within:ring-blue-600 ${blocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              {field.field_type === 'file' ? (
                <><path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 16v4h16v-4"/></>
              ) : (
                <><path d="M14 4H10L8 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4z"/><circle cx="12" cy="13" r="3"/></>
              )}
            </svg>
            <span className="font-semibold">{busy ? 'Uploading...' : field.field_type === 'file' ? 'Add files' : 'Add photos'}</span>
            <span className="text-xs text-slate-600">{field.field_type === 'file' ? 'Choose files' : 'Take a photo or choose from library'}</span>
            <input
              id={id}
              type="file"
              accept={allowed.join(',')}
              multiple={max - paths.length > 1}
              disabled={blocked}
              onChange={e => {
                const files = Array.from(
                  e.currentTarget.files ?? []
                );
    
                e.currentTarget.value = '';
    
                void upload(files);
              }}
              className="sr-only"
            />
          </label>
        </div>
      ) : null}

      {companion && (
        <CompanionCamera
          {...companion}
          remaining={Math.max(0, max - paths.length)}
          disabled={blocked}
          onPhoto={receiveCompanionPhoto}
        />
      )}

      {paths.map((path, index) => (
        <div
          key={`${index}:${path}`}
          className="flex items-center justify-between rounded border p-2 text-sm"
        >
          <span>
            {signature
              ? 'Signature saved'
              : `${field.field_type === 'file' ? 'Attachment' : 'Photo'} ${index + 1} saved`}
          </span>

          <button
            type="button"
            disabled={blocked}
            className="text-red-700 disabled:opacity-50"
            onClick={() => {
              if (lock.current) return;

              onChange(
                paths.filter(
                  (_, i) => i !== index
                )
              );

              setHasInk(false);
              setMessage('');
            }}
          >
            Remove
          </button>
        </div>
      ))}

      <p className="text-xs text-gray-500">
        {paths.length}/{max} saved.
        Maximum 10 MB per file.
      </p>

      {busy && (
        <p role="status" className="text-sm">
          {signature
            ? 'Saving signature...'
            : 'Uploading attachments...'}
        </p>
      )}

      {field.help_text && (
        <p className="text-xs text-gray-500">
          {field.help_text}
        </p>
      )}

      {(message || error) && (
        <p
          role="alert"
          className="text-sm text-red-600"
        >
          {message || error}
        </p>
      )}
    </div>
  );
}
