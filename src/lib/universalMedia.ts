import { supabase } from '@/lib/supabase';

export type MediaBucket = 'custom-form-media' | 'external-pickup-signatures' | 'package-photos';
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const customPath = new RegExp(`^(?:anonymous|${uuid})/${uuid}/[a-zA-Z0-9_-]+/${uuid}\\.(?:jpg|png|webp|pdf)$`, 'i');
export async function resolveMediaReference(raw: string, legacyBucket: MediaBucket = 'custom-form-media'): Promise<string> {
  const value = raw.trim();
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return value;
  if (/^https?:\/\//i.test(value)) {
    const url = new URL(value);
    const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (url.origin !== project.origin || !url.pathname.startsWith('/storage/v1/object/public/package-photos/') || url.username || url.password) throw new Error('Untrusted media URL');
    return url.href;
  }
  if (!value || value.split('/').some(part => !part || part === '.' || part === '..' || !/^[a-zA-Z0-9_.-]+$/.test(part))) throw new Error('Invalid media reference');
  const prefix = 'custom-form-media/';
  const qualified = value.startsWith(prefix);
  const objectPath = qualified ? value.slice(prefix.length) : value;
  const bucket = qualified || customPath.test(objectPath) ? 'custom-form-media' : legacyBucket;
  if (bucket === 'custom-form-media' && !customPath.test(objectPath)) throw new Error('Invalid custom media path');
  if (bucket === 'package-photos') return supabase.storage.from(bucket).getPublicUrl(objectPath).data.publicUrl;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 300);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Attachment unavailable');
  return data.signedUrl;
}
