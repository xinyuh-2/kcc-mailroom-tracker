import { supabase } from '@/lib/supabase';
import type { WorkflowSubmission } from './types';
import type { WorkflowExecutionOptions } from './execute';

// Candidate adapter only. Do not wire into production until RPC grants,
// media conversion, record readers and operational validation are ready.
export async function submitUniversalCandidate(formKey: string, submission: WorkflowSubmission, options: WorkflowExecutionOptions = {}) {
  const system = submission.p_system_values ?? {};
  const custom = submission.p_custom_values;
  if (Object.keys(custom).some(key => Object.prototype.hasOwnProperty.call(system, key))) throw new Error('Duplicate field key');
  const operation: Record<string, unknown> = {};
  if (formKey === 'intake' && options.existingPackageId) operation.existing_package_id = options.existingPackageId;
  if (formKey === 'external_pickup' && !Object.prototype.hasOwnProperty.call(system, 'package_ids') && options.packageIds?.length) operation.package_ids = options.packageIds;
  const payload = {
    p_form_key: formKey,
    p_configuration_version: submission.p_configuration_version,
    p_submission_id: submission.p_submission_id,
    p_values: { ...system, ...custom },
    p_operation: operation,
  };
  const { data, error } = options.intakeRequestId
    ? await supabase.rpc('complete_universal_intake_request', {
        p_request: options.intakeRequestId, p_payload: payload,
      })
    : await supabase.rpc('submit_universal_form', payload);
  if (error) throw new Error(error.message);
  if (!data || data.success !== true || typeof data.record_id !== 'string') throw new Error('Submission result uncertain. Check records before retrying.');
  return data;
}
