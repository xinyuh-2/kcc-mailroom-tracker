import { submitIntake } from './intake';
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

  switch (workflow.type) {

    case 'package_intake':
      recordId = await submitIntake(
        submission,
        {
          existingPackageId:
            options.existingPackageId ?? null,
        }
      );
      break;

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
  };
}