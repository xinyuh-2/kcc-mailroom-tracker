import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BUILT_IN_FORM_KEYS = new Set([
  'intake',
  'delivery',
  'external_pickup',
  'security_guard',
]);

export function buildCustomPayload(
  formKey: string,
  submission: WorkflowSubmission
) {
  const key = formKey.trim();

  if (!key) {
    throw new Error('Form key is required.');
  }

  if (BUILT_IN_FORM_KEYS.has(key)) {
    throw new Error(
      'This form requires its designated workflow.'
    );
  }

  if (
    !UUID_PATTERN.test(
      submission.p_submission_id
    )
  ) {
    throw new Error('Invalid submission ID.');
  }

  if (
    !Number.isInteger(
      submission.p_configuration_version
    ) ||
    submission.p_configuration_version < 1
  ) {
    throw new Error(
      'Invalid configuration version.'
    );
  }

  const values = {
    ...(submission.p_system_values ?? {}),
    ...submission.p_custom_values,
  };

  return {
    p_form_key: key,

    p_configuration_version:
      submission.p_configuration_version,

    p_submission_id:
      submission.p_submission_id,

    p_values: values,
  };
}

export async function submitCustomForm(
  formKey: string,
  submission: WorkflowSubmission
): Promise<string> {
  const payload = buildCustomPayload(
    formKey,
    submission
  );

  const { data, error } = await supabase.rpc(
    'submit_custom_form',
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
      'No valid form submission ID was returned.'
    );
  }

  return data;
}