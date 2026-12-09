import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';

export interface DeliveryOptions {
  recipientName: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  return value.trim() || null;
}

function requiredText(
  value: unknown,
  label: string
): string {
  const result = optionalText(value);

  if (!result) {
    throw new Error(`${label} is required.`);
  }

  return result;
}

function packageIds(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some(
      item =>
        typeof item !== 'string' ||
        !UUID_PATTERN.test(item)
    )
  ) {
    throw new Error(
      'Please select valid pending packages.'
    );
  }

  return [...new Set(value as string[])];
}

function staffId(value: unknown): string | null {
  const id = optionalText(value);
  if (!id) return null;

  if (!UUID_PATTERN.test(id)) {
    throw new Error('Invalid staff selection.');
  }

  return id;
}

function mediaValues(
  value: unknown,
  label: string
): string[] {
  if (value == null) return [];

  if (
    !Array.isArray(value) ||
    value.some(
      item =>
        typeof item !== 'string' ||
        !item.trim()
    )
  ) {
    throw new Error(`Invalid ${label}.`);
  }

  return value as string[];
}

function signatureValue(
  value: unknown
): string | null {
  const signatures = mediaValues(
    value,
    'recipient signature'
  );

  if (signatures.length > 1) {
    throw new Error(
      'Only one recipient signature is allowed.'
    );
  }

  return signatures[0] ?? null;
}

export function buildDeliveryPayload(
  submission: WorkflowSubmission,
  options: DeliveryOptions
) {
  const values = submission.p_system_values;

  if (!values) {
    throw new Error(
      'Package delivery system values are missing.'
    );
  }

  return {
    p_package_ids: packageIds(
      values.package_ids
    ),

    p_recipient_name: requiredText(
      options.recipientName,
      'Addressee'
    ),

    p_picked_up_by: optionalText(
      values.picked_up_by
    ),

    p_recipient_position: optionalText(
      values.recipient_position
    ),

    p_staff_id: staffId(
      values.delivered_by
    ),

    p_notes: optionalText(
      values.delivery_notes
    ),

    p_signature_url: signatureValue(
      values.signature
    ),

    p_photo_urls: mediaValues(
      values.delivery_photos,
      'delivery photos'
    ),

    p_configuration_version:
      submission.p_configuration_version,

    p_submission_id:
      submission.p_submission_id,

    p_custom_values:
      submission.p_custom_values,
  };
}

export async function submitDelivery(
  submission: WorkflowSubmission,
  options: DeliveryOptions
): Promise<string> {
  const payload = buildDeliveryPayload(
    submission,
    options
  );

  const { data, error } = await supabase.rpc(
    'submit_package_delivery_flex',
    payload
  );

  if (error) {
    throw new Error(error.message);
  }

  if (
    typeof data !== 'string' ||
    !UUID_PATTERN.test(data)
  ) {
    throw new Error(
      'No valid delivery ID was returned.'
    );
  }

  return data;
}