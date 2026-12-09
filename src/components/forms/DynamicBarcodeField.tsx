'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import {
  Html5Qrcode,
  Html5QrcodeSupportedFormats,
} from 'html5-qrcode';

import type { DynamicFieldProps } from './DynamicField';

const BARCODE_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
  Html5QrcodeSupportedFormats.PDF_417,
  Html5QrcodeSupportedFormats.AZTEC,
  Html5QrcodeSupportedFormats.MAXICODE,
];

export default function DynamicBarcodeField({
  field,
  value,
  onChange,
  error,
  disabled = false,
}: DynamicFieldProps) {
  const id = useId();

  const readerId =
    `barcode-reader-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onChangeRef = useRef(onChange);
  const cleanupRef = useRef<Promise<void>>(
    Promise.resolve()
  );

  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [canTorch, setCanTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (disabled) {
      setScanning(false);
    }
  }, [disabled]);

  useEffect(() => {
    if (!scanning || disabled) return;

    let cancelled = false;
    let completed = false;
    let scanner: Html5Qrcode | null = null;

    async function start() {
      await cleanupRef.current;

      if (cancelled) return;

      setStarting(true);
      setMessage('');
      setTorchOn(false);
      setCanTorch(false);
      setZoomed(false);

      try {
        scanner = new Html5Qrcode(readerId, {
          formatsToSupport:
            field.field_type === 'qr_code'
              ? [Html5QrcodeSupportedFormats.QR_CODE]
              : BARCODE_FORMATS,

          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },

          verbose: false,
        });

        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            disableFlip: false,

            videoConstraints: {
              facingMode: {
                ideal: 'environment',
              },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          },

          decodedText => {
            if (cancelled || completed) return;

            const result = decodedText.trim();

            if (!result) return;

            completed = true;

            if (
              typeof navigator.vibrate === 'function'
            ) {
              navigator.vibrate(100);
            }

            onChangeRef.current(result);

            setScanning(false);
          },

          () => {}
        );

        if (cancelled || completed) return;

        try {
          const capabilities =
            scanner.getRunningTrackCapabilities() as
              MediaTrackCapabilities & {
                torch?: boolean;
              };

          setCanTorch(Boolean(capabilities.torch));
        } catch {
          setCanTorch(false);
        }

        try {
          await scanner.applyVideoConstraints({
            advanced: [
              {
                focusMode: 'continuous',
              } as MediaTrackConstraintSet,
            ],
          });
        } catch {
          // Autofocus is device-dependent.
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Barcode scanner error:', err);

          setMessage(
            'Unable to start camera. Check camera permissions and try again.'
          );

          setScanning(false);
        }
      } finally {
        if (!cancelled) {
          setStarting(false);
        }
      }
    }

    const startPromise = start();

    return () => {
      cancelled = true;

      cleanupRef.current = startPromise.then(
        async () => {
          if (!scanner) return;

          try {
            if (scanner.isScanning) {
              await scanner.stop();
            }
          } catch {
            // Camera may already be stopped.
          }

          try {
            scanner.clear();
          } catch {
            // Reader may already be removed.
          }

          if (scannerRef.current === scanner) {
            scannerRef.current = null;
          }
        }
      );
    };
  }, [
    scanning,
    disabled,
    readerId,
    field.field_type,
  ]);

  async function toggleTorch() {
    const scanner = scannerRef.current;

    if (!scanner || !scanner.isScanning) return;

    const next = !torchOn;

    try {
      await scanner.applyVideoConstraints({
        advanced: [
          {
            torch: next,
          } as MediaTrackConstraintSet,
        ],
      });

      setTorchOn(next);
    } catch {
      setCanTorch(false);
    }
  }

  async function toggleZoom() {
    const scanner = scannerRef.current;

    if (!scanner || !scanner.isScanning) return;

    const next = !zoomed;

    try {
      await scanner.applyVideoConstraints({
        advanced: [
          {
            zoom: next ? 2 : 1,
          } as MediaTrackConstraintSet,
        ],
      });

      setZoomed(next);
    } catch {
      setMessage(
        'Camera zoom is not supported on this device.'
      );
    }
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

      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={
            typeof value === 'string'
              ? value
              : ''
          }
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          placeholder={
            field.placeholder ||
            'Scan or enter barcode'
          }
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border p-3"
        />

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setMessage('');
            setStarting(!scanning);
            setScanning(previous => !previous);
          }}
          className={`rounded-lg px-4 py-2 font-medium text-white disabled:opacity-50 ${
            scanning
              ? 'bg-red-700'
              : 'bg-slate-900'
          }`}
        >
          {scanning
            ? 'Stop'
            : field.field_type === 'qr_code'
              ? 'Scan QR'
              : 'Scan Barcode'}
        </button>
      </div>

      <div
        className={
          scanning
            ? 'overflow-hidden rounded-xl border bg-black'
            : 'hidden'
        }
      >
        <div className="relative">
          <div
            id={readerId}
            className="w-full"
          />

          {scanning && !starting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className="h-[3px] w-[84%] rounded-full bg-emerald-400"
                style={{
                  boxShadow:
                    '0 0 14px 3px rgba(52,211,153,0.95)',
                }}
              />
            </div>
          )}
        </div>

        {starting && (
          <p className="p-3 text-center text-sm text-white">
            Starting camera...
          </p>
        )}

        {scanning && !starting && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-900 p-3 text-white">
            <span className="text-xs">
              Keep the entire barcode visible.
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void toggleZoom()}
                className="rounded bg-gray-700 px-3 py-1 text-xs"
              >
                {zoomed ? '2x Zoom ON' : '1x Zoom'}
              </button>

              {canTorch && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`rounded px-3 py-1 text-xs ${
                    torchOn
                      ? 'bg-amber-500 text-black'
                      : 'bg-gray-700'
                  }`}
                >
                  {torchOn ? 'Flash ON' : 'Flash'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {field.help_text && (
        <p className="text-xs text-gray-500">
          {field.help_text}
        </p>
      )}

      {message && (
        <p role="alert" className="text-sm text-red-600">
          {message}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}