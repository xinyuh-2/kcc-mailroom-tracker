
import { supabase } from '@/lib/supabase';

export function normalizeList(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.filter(
      (item): item is string =>
        typeof item === 'string' && item.trim().length > 0
    );
  }

  if (typeof val === 'string' && val.trim().length > 0) {
    return [val.trim()];
  }

  return [];
}

export function extractSignatureRaw(
  pkg: Record<string, unknown>
): string {
  return (
    (typeof pkg.signature_url === 'string' && pkg.signature_url) ||
    (typeof pkg.recipient_signature === 'string' && pkg.recipient_signature) ||
    (typeof pkg.signature === 'string' && pkg.signature) ||
    (typeof pkg.signature_data === 'string' && pkg.signature_data) ||
    ''
  );
}

export function sanitizeFilePart(value: string): string {
  return (value || 'package')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
}

export function guessExtensionFromUrlOrMime(
  url: string,
  mimeType?: string
): string {
  if (mimeType?.includes('png')) return 'png';
  if (mimeType?.includes('webp')) return 'webp';
  if (mimeType?.includes('gif')) return 'gif';
  if (mimeType?.includes('jpeg') || mimeType?.includes('jpg')) {
    return 'jpg';
  }

  const clean = url.split('?')[0].toLowerCase();

  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  if (clean.endsWith('.gif')) return 'gif';
  if (clean.endsWith('.jpeg')) return 'jpeg';

  return 'jpg';
}

export async function triggerSingleFileDownload(
  url: string,
  filename: string
): Promise<void> {
  if (!url) return;

  try {
    const response = await fetch(url);

    if (!response.ok) throw new Error('Fetch failed');

    const blob = await response.blob();
    const ext = guessExtensionFromUrlOrMime(url, blob.type);

    const finalName = filename.includes('.')
      ? filename
      : `${filename}.${ext}`;

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = objectUrl;
    link.download = finalName;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    const link = document.createElement('a');

    link.href = url;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noreferrer';

    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

export function escapeHtml(val: unknown): string {
  const str = val == null ? '' : String(val);

  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function resolveSignedUrl(
  urlOrPath: string
): Promise<string> {
  if (!urlOrPath) return '';

  if (
    urlOrPath.startsWith('data:') ||
    urlOrPath.startsWith('blob:')
  ) {
    return urlOrPath;
  }

  const marker = '/package-photos/';
  const idx = urlOrPath.indexOf(marker);

  const objectPath =
    idx !== -1
      ? decodeURIComponent(
          urlOrPath.slice(idx + marker.length).split('?')[0]
        )
      : !urlOrPath.startsWith('http')
        ? urlOrPath
        : null;

  if (!objectPath) return urlOrPath;

  const { data } = await supabase.storage
    .from('package-photos')
    .createSignedUrl(objectPath, 300);

  return data?.signedUrl || urlOrPath;
}

export async function resolveSignatureSource(
  rawSig: string
): Promise<string> {
  if (!rawSig || !rawSig.trim()) return '';

  const trimmed = rawSig.trim();

  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  if (
    trimmed.startsWith('http') ||
    trimmed.includes('/package-photos/') ||
    !trimmed.includes(' ')
  ) {
    const signed = await resolveSignedUrl(trimmed);

    return signed.startsWith('http') ||
      signed.startsWith('data:image/')
      ? signed
      : `data:image/png;base64,${trimmed}`;
  }

  return `data:image/png;base64,${trimmed}`;
}
