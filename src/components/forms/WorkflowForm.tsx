'use client';

import { useState } from 'react';
import type { DirectoryEntry } from '@/types/mailroom';
import UniversalForm from './UniversalForm';
import type { DynamicSubmission } from './DynamicForm';

import {
  executeWorkflow,
  type WorkflowExecutionOptions,
  type WorkflowExecutionResult,
} from '@/components/forms/workflows/execute';

import { getWorkflow } from '@/components/forms/workflows/registry';

interface WorkflowFormProps {
  formKey: string;
  directory?: DirectoryEntry[];
  engine?: 'legacy' | 'universal';
  options?: WorkflowExecutionOptions;
  onSaved?: (
    result: WorkflowExecutionResult
  ) => void | Promise<void>;
}

export default function WorkflowForm({
  formKey,
  options = {},
  directory = [],
  engine = 'legacy',
  onSaved,
}: WorkflowFormProps) {
  const [tracking, setTracking] = useState<string | undefined>();
  const [warnings, setWarnings] = useState<string[]>([]);
  const workflow = getWorkflow(formKey);
  const previewOnly = !workflow.ready && process.env.NODE_ENV === 'development';

  async function handleSubmit(
    submission: DynamicSubmission
  ) {
    if (!workflow.ready) {
      throw new Error(
        `${workflow.label} is not enabled yet.`
      );
    }

    setWarnings([]);
    setTracking(undefined);
    const result = await executeWorkflow(
      formKey,
      submission,
      { ...options, ...(formKey==='intake' && submission.intakeRequestId ? {intakeRequestId:submission.intakeRequestId}:{}), ...(formKey === 'external_pickup' ? { packageIds: submission.packageIds ?? options.packageIds } : {}), ...(formKey === 'delivery' ? { recipientName: submission.recipientName ?? options.recipientName } : {}), ...(formKey === 'intake' && submission.existingPackageId !== undefined ? { existingPackageId: submission.existingPackageId } : {}) },
      engine
    );

    setWarnings(result.warnings ?? []);
    setTracking(result.internalTrackingNumber);

    // The database submission has succeeded.
    // A refresh failure must not cause resubmission.
    try {
      await onSaved?.(result);
    } catch (err) {
      setWarnings(previous => [...previous, 'Record saved, but refresh failed. Refresh the page; do not submit again.']);
      console.error(
        'Record saved, but refresh failed:',
        err
      );
    }
  }

  return (
    <div className="space-y-4">
      {!workflow.ready && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 p-4"
        >
          <p className="font-medium text-amber-800">
            Development Preview
          </p>

          <p className="mt-1 text-sm text-amber-700">
            This workflow cannot save records.
            Submissions and attachment uploads
            are unavailable.
          </p>
        </div>
      )}

      {tracking && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-800">Last saved package — Internal tracking: <strong>{tracking}</strong></div>}
      {warnings.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {warnings.map(warning => <p key={warning}>{warning}</p>)}
        </div>
      )}

      <UniversalForm
        key={formKey}
        formKey={formKey}
        onSubmit={handleSubmit}
        disabled={!workflow.ready && !previewOnly}
        previewOnly={previewOnly}
        engine={engine}
        directory={directory}
        submitLabel="Submit"
      />
    </div>
  );
}
