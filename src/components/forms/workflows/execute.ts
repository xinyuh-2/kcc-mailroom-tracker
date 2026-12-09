import { supabase } from '@/lib/supabase';
import { saveIntakeRecipient } from '@/lib/directory';
import { submitIntake, buildIntakePayload } from './intake';
import { submitDelivery } from './delivery';
import { submitExternalPickup } from './externalPickup';
import { submitSecurityGuard } from './securityGuard';
import { submitCustomForm } from './custom';

import { getWorkflow } from './registry';
import type { WorkflowSubmission } from './types';

export interface WorkflowExecutionOptions {
  existingPackageId?: string | null;
  recipientName?: string;
  packageIds?: string[];
}

export interface WorkflowExecutionResult {
  recordId: string;
  formKey: string;
  workflowType: string;
  warnings?: string[];
  internalTrackingNumber?: string;
}

export async function executeWorkflow(
  formKey: string,
  submission: WorkflowSubmission,
  options: WorkflowExecutionOptions = {}
): Promise<WorkflowExecutionResult> {

  const workflow = getWorkflow(formKey);

  // Prevent unfinished workflows from
  // writing to the production database.
  if (!workflow.ready) {
    throw new Error(
      `${workflow.label} is not enabled yet.`
    );
  }

  let recordId: string;
  let internalTrackingNumber: string | undefined;
  const warnings: string[] = [];

  switch (workflow.type) {

    case 'package_intake': {
      recordId = await submitIntake(
        submission,
        {
          existingPackageId:
            options.existingPackageId ?? null,
        }
      );
      try {
        const payload = buildIntakePayload(submission, options);
        if (payload.p_recipient_name && payload.p_recipient_email) {
          await saveIntakeRecipient({
            name: payload.p_recipient_name,
            email: payload.p_recipient_email,
            building: payload.p_building,
            room_number: payload.p_room_number,
          });
        }
      } catch (err) {
        console.error('Recipient directory update failed:', err);
        warnings.push('Package saved, but the recipient directory could not be updated. Do not submit the package again.');
      }
      try {
        const { data, error } = await supabase.from('packages')
          .select('internal_tracking_number').eq('id', recordId).single();
        if (error || !data?.internal_tracking_number) throw new Error('Tracking unavailable');
        internalTrackingNumber = data.internal_tracking_number;
      } catch {
        warnings.push('Package saved, but internal tracking could not be retrieved. Check the package log; do not resubmit.');
      }
      break;
    }

    case 'package_delivery':
      recordId = await submitDelivery(
        submission,
        {
          recipientName:
            options.recipientName ?? '',
        }
      );
      break;

    case 'external_pickup':
      recordId = await submitExternalPickup(
        submission,
        {
          packageIds:
            options.packageIds ?? [],
        }
      );
      break;

    case 'security_guard':
      recordId = await submitSecurityGuard(
        submission
      );
      break;

    case 'custom':
      recordId = await submitCustomForm(
        formKey,
        submission
      );
      break;

    default:
      throw new Error(
        'Unsupported workflow type.'
      );
  }

  return {
    recordId,
    formKey,
    workflowType: workflow.type,
    warnings,
    internalTrackingNumber,
  };
}