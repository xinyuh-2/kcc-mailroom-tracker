import { supabase } from '@/lib/supabase';

export type MediaStorageMode =
  | 'package-photo'
  | 'delivery-signature'
  | 'external-signature'
  | 'custom-media';

export interface MediaContext {
  engine?: 'legacy' | 'universal';
  formKey: string;
  fieldKey: string;
  fieldType: string;
  isSystem: boolean;
  submissionId: string;
}

export function resolveMediaMode(
  context: MediaContext
): MediaStorageMode {
  if (context.engine === 'universal' || !context.isSystem) {
    return 'custom-media';
  }

  const { formKey, fieldKey } = context;

  if (
    (formKey === 'intake' ||
      formKey === 'security_guard') &&
    fieldKey === 'intake_photos' && context.fieldType === 'photo'
  ) {
    return 'package-photo';
  }

  if (
    formKey === 'delivery' &&
    fieldKey === 'delivery_photos' && context.fieldType === 'photo'
  ) {
    return 'package-photo';
  }

  if (
    formKey === 'delivery' &&
    fieldKey === 'signature' && context.fieldType === 'signature'
  ) {
    return 'delivery-signature';
  }

  if (
    formKey === 'external_pickup' &&
    fieldKey === 'signature' && context.fieldType === 'signature'
  ) {
    return 'external-signature';
  }

  return 'custom-media';
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read attachment.'));
      }
    };

    reader.onerror = () => {
      reject(new Error('Unable to read attachment.'));
    };

    reader.readAsDataURL(blob);
  });
}

async function compressPhoto(
  file: File
): Promise<Blob> {
  const url = URL.createObjectURL(file);

  try {
    const image = new Image();

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();

      image.onerror = () =>
        reject(new Error('Unable to load image.'));

      image.src = url;
    });

    const scale = Math.min(
      1,
      1000 / image.width,
      1000 / image.height
    );

    const canvas = document.createElement('canvas');

    canvas.width = Math.max(
      1,
      Math.round(image.width * scale)
    );

    canvas.height = Math.max(
      1,
      Math.round(image.height * scale)
    );

    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw new Error('Unable to process image.');
    }

    ctx.fillStyle = '#ffffff';

    ctx.fillRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    ctx.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height
    );

    return await new Promise<Blob>(
      (resolve, reject) => {
        canvas.toBlob(
          blob => {
            if (blob) {
              resolve(blob);
            } else {
              reject(
                new Error('Image compression failed.')
              );
            }
          },
          'image/jpeg',
          0.7
        );
      }
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function fileExtension(file: File): string {
  switch (file.type) {
    case 'image/jpeg':
      return 'jpg';

    case 'image/png':
      return 'png';

    case 'image/webp':
      return 'webp';

    case 'application/pdf':
      return 'pdf';

    default:
      throw new Error('Unsupported attachment type.');
  }
}

export async function uploadWorkflowMedia(
  file: File,
  context: MediaContext
): Promise<string> {
  if (
    file.size === 0 ||
    file.size > 10 * 1024 * 1024
  ) {
    throw new Error(
      'Attachment must be between 1 byte and 10 MB.'
    );
  }

  if (
    !/^[a-zA-Z0-9_-]+$/.test(context.fieldKey)
  ) {
    throw new Error('Invalid media field key.');
  }

  if (context.fieldType === 'signature' && file.size > 2097152) throw new Error('Signature exceeds 2 MB.');
  const extension = fileExtension(file);
  const mode = resolveMediaMode(context);

  if (
    context.fieldType === 'signature' &&
    file.type !== 'image/png'
  ) {
    throw new Error('Signature must be a PNG image.');
  }

  if (
    context.fieldType === 'photo' &&
    !file.type.startsWith('image/')
  ) {
    throw new Error('Select a valid image.');
  }

  // Delivery signatures retain their existing
  // data URL format.
  if (mode === 'delivery-signature') {
    return toDataUrl(file);
  }

  // Intake, delivery and security guard photos.
  if (mode === 'package-photo') {
    const blob = await compressPhoto(file);

    const path = `${crypto.randomUUID()}.jpg`;

    const { error } = await supabase.storage
      .from('package-photos')
      .upload(path, blob, {
        contentType: 'image/jpeg',
        upsert: false,
      });

    if (error) {
      throw new Error(error.message);
    }

    const { data } = supabase.storage
      .from('package-photos')
      .getPublicUrl(path);

    return data.publicUrl;
  }

  // Existing authenticated storage behavior.
  const { data, error: authError } =
    await supabase.auth.getUser();

  if (mode === 'external-signature' && (authError || !data.user)) {
    throw new Error(
      'Sign in before uploading attachments.'
    );
  }

  if (authError && authError.name !== 'AuthSessionMissingError') throw new Error(authError.message);
  const userId = data.user?.id ?? 'anonymous';

  // External pickup signatures retain their
  // existing storage path format.
  if (mode === 'external-signature') {
    const path =
      `${userId}/${crypto.randomUUID()}.png`;

    const { error } = await supabase.storage
      .from('external-pickup-signatures')
      .upload(path, file, {
        contentType: 'image/png',
        upsert: false,
      });

    if (error) {
      throw new Error(error.message);
    }

    return path;
  }

  // Manager-created custom media fields.
  const path = [
    userId,
    context.submissionId,
    context.fieldKey,
    `${crypto.randomUUID()}.${extension}`,
  ].join('/');

  const { error } = await supabase.storage
    .from('custom-form-media')
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    throw new Error(error.message);
  }

  return path;
}