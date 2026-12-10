import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';

// Manager-only validation. Never creates a package or submission record.
export async function validateUniversalCandidate(formKey: string, submission: WorkflowSubmission) {
  const system = submission.p_system_values ?? {};
  const custom = submission.p_custom_values;
  if (Object.keys(custom).some(key => Object.prototype.hasOwnProperty.call(system, key))) {
    throw new Error('Duplicate field key');
  }
  const { data, error } = await supabase.rpc('preview_universal_validation', {
    p_form_key: formKey,
    p_configuration_version: submission.p_configuration_version,
    p_submission_id: submission.p_submission_id,
    p_values: { ...system, ...custom },
  });
  if (error) throw new Error(error.message);
  return data;
}
