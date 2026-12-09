import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalText(
  value: unknown
): string | null {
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

function guardId(value: unknown): string {
  const id = requiredText(
    value,
    'Security guard'
  );

  if (!UUID_PATTERN.test(id)) {
    throw new Error(
      'Please select a valid security guard.'
    );
  }

  return id;
}

function photoValues(value: unknown): string[] {
  if (value == null) return [];

  if (
    !Array.isArray(value) ||
    value.some(
      item =>
        typeof item !== 'string' ||
        !item.trim()
    )
  ) {
    throw new Error('Invalid evidence photos.');
  }

  return value as string[];
}

export function buildSecurityGuardPayload(
  submission: WorkflowSubmission
) {
  const values = submission.p_system_values;

  if (!values) {
    throw new Error(
      'Security guard system values are missing.'
    );
  }

  return {
    p_guard_id: guardId(
      values.received_by
    ),

    p_found_building: requiredText(
      values.found_building,
      'Building found'
    ),

    p_found_location: requiredText(
      values.found_location,
      'Exact location found'
    ),

    p_stored_location: optionalText(
      values.stored_location
    ),

    p_notes: optionalText(
      values.notes
    ),

    p_photo_urls: photoValues(
      values.intake_photos
    ),

    p_configuration_version:
      submission.p_configuration_version,

    p_submission_id:
      submission.p_submission_id,

    p_custom_values:
      submission.p_custom_values,
  };
}

export async function submitSecurityGuard(
  submission: WorkflowSubmission
): Promise<string> {
  const payload =
    buildSecurityGuardPayload(submission);

  const { data, error } = await supabase.rpc(
    'submit_security_guard_report',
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
      'No valid security report ID was returned.'
    );
  }

  return data;
}