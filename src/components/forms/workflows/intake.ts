import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';
import { findTrackingMatches, isBlockingMatch } from './tracking';

interface IntakeOptions {
  existingPackageId?: string | null;
}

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
    throw new Error('Invalid package photos.');
  }

  return value as string[];
}

export function buildIntakePayload(
  submission: WorkflowSubmission,
  options: IntakeOptions = {}
) {
  const values = submission.p_system_values;

  if (!values) {
    throw new Error(
      'Package intake system values are missing.'
    );
  }

  return {
    p_tracking_number: requiredText(
      values.tracking_number,
      'Tracking number'
    ),

    p_recipient_name: optionalText(
      values.recipient_name
    ),

    p_recipient_email: optionalText(
      values.recipient_email
    ),

    p_carrier: requiredText(
      values.carrier,
      'Company'
    ),

    p_carrier_type: requiredText(
      values.carrier_type,
      'Service type'
    ),

    p_building: requiredText(
      values.building,
      'Building'
    ),

    p_room_number: optionalText(
      values.room_number
    ),

    p_staff_id: requiredText(
      values.received_by,
      'Processed by'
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

    p_existing_package_id:
      options.existingPackageId ?? null,
  };
}

export async function submitIntake(
  submission: WorkflowSubmission,
  options: IntakeOptions = {}
): Promise<string> {
  const payload = buildIntakePayload(
    submission,
    options
  );

  const matches = await findTrackingMatches(payload.p_tracking_number, payload.p_existing_package_id);
  if (matches.some(match => isBlockingMatch(match, payload.p_carrier))) {
    throw new Error('This pending package has already been logged.');
  }
  if (matches.length && !window.confirm('An existing record has this tracking number. Have you reviewed it and confirmed this is a different package?')) {
    throw new Error('Intake cancelled for tracking number review.');
  }

  const { data, error } = await supabase.rpc(
    'submit_package_intake',
    payload
  );

  if (error) {
    if (error.code === '23505' && error.message.includes('idx_packages_unique_pending_tracking')) {
      throw new Error('This pending package has already been logged.');
    }
    throw new Error(error.message);
  }

  if (typeof data !== 'string' || !data) {
    throw new Error(
      'No package ID was returned.'
    );
  }

  return data;
}