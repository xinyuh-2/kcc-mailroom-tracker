import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';

export interface ExternalPickupOptions {
  packageIds: string[];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalText(
  value: unknown
): string | null {
  if (typeof value !== 'string') return null;

  return value.trim() || null;
}

function normalizePackageIds(
  value: unknown
): string[] {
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
      'Select at least one valid pending package.'
    );
  }

  return [...new Set(value as string[])];
}

function signatureValue(
  value: unknown
): string | null {
  if (value == null) return null;

  if (
    !Array.isArray(value) ||
    value.length > 1 ||
    value.some(
      item =>
        typeof item !== 'string' ||
        !item.trim()
    )
  ) {
    throw new Error('Invalid addressee signature.');
  }

  return value[0] ?? null;
}

export function buildExternalPickupPayload(
  submission: WorkflowSubmission,
  options: ExternalPickupOptions
) {
  const values = submission.p_system_values;

  if (!values) {
    throw new Error(
      'External pickup system values are missing.'
    );
  }

  return {
    p_package_ids: normalizePackageIds(
      options.packageIds
    ),

    p_addressee_name: optionalText(
      values.addressee_name
    ),

    p_department: optionalText(
      values.department
    ),

    p_building: optionalText(
      values.building
    ),

    p_room_number: optionalText(
      values.room_number
    ),

    p_email: optionalText(
      values.email
    ),

    p_signature_url: signatureValue(
      values.signature
    ),

    p_configuration_version:
      submission.p_configuration_version,

    p_submission_id:
      submission.p_submission_id,

    p_custom_values:
      submission.p_custom_values,
  };
}

export async function submitExternalPickup(
  submission: WorkflowSubmission,
  options: ExternalPickupOptions
): Promise<string> {
  const payload = buildExternalPickupPayload(
    submission,
    options
  );

  const { data, error } = await supabase.rpc(
    'submit_external_pickup',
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
      'No valid external pickup ID was returned.'
    );
  }

  return data;
}