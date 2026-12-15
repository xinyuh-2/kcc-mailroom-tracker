import { supabase } from '@/lib/supabase';
import { saveIntakeRecipient } from '@/lib/directory';
import { submitIntake, buildIntakePayload } from './intake';
import { submitDelivery } from './delivery';
import { submitExternalPickup } from './externalPickup';
import { submitSecurityGuard } from './securityGuard';
import { submitCustomForm } from './custom';

import { submitUniversalCandidate } from './universal';
import { findTrackingMatches, isBlockingMatch } from './tracking';
import { getWorkflow } from './registry';
import type { WorkflowSubmission } from './types';

export interface WorkflowExecutionOptions {
  intakeRequestId?: string;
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
  options: WorkflowExecutionOptions = {},
  engine: 'legacy' | 'universal' = 'legacy'
): Promise<WorkflowExecutionResult> {

  const workflow = getWorkflow(formKey);
  if (options.intakeRequestId && (workflow.type !== 'package_intake' || options.existingPackageId)) {
    throw new Error('Choose a single report for Package Intake.');
  }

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

  if (engine === 'universal') {
    if (workflow.type === 'custom') throw new Error('Custom record integration is not enabled yet.');
    if (workflow.type === 'package_intake') {
      const payload = buildIntakePayload(submission, options);
      const matches = await findTrackingMatches(payload.p_tracking_number ?? '', payload.p_existing_package_id);
      if (matches.some(match => isBlockingMatch(match, payload.p_carrier))) throw new Error('This pending package has already been logged.');
      if (matches.length && !window.confirm('Review the existing tracking number. Is this a different package?')) throw new Error('Intake cancelled.');
    }
    const result = await submitUniversalCandidate(formKey, submission, options);
    const parent = workflow.type === 'package_delivery' ? result.delivery_id : workflow.type === 'external_pickup' ? result.external_pickup_id : result.package_id;
    if (typeof parent !== 'string' || !parent) throw new Error('Submission result uncertain. Check records before retrying.');
    recordId = parent;
  } else switch (workflow.type) {

    case 'package_intake': {
      recordId = await submitIntake(
        submission,
        {
          intakeRequestId: options.intakeRequestId,
          existingPackageId:
            options.existingPackageId ?? null,
        }
      );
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

  if (workflow.type === 'package_intake') {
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
        console.warn('Recipient directory update failed:', err);
        warnings.push('Package saved successfully, but the recipient directory could not be updated');
      }
      try {
        const { data, error } = await supabase.from('packages')
          .select('internal_tracking_number').eq('id', recordId).single();
        if (error || !data?.internal_tracking_number) throw new Error('Tracking unavailable');
        internalTrackingNumber = data.internal_tracking_number;
      } catch {
        warnings.push('Package saved, but internal tracking could not be retrieved. Check the package log; do not resubmit.');
      }
  }

  return {
    recordId,
    formKey,
    workflowType: workflow.type,
    warnings,
    internalTrackingNumber,
  };
}