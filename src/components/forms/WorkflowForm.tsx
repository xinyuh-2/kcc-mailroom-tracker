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
  options?: WorkflowExecutionOptions;
  onSaved?: (
    result: WorkflowExecutionResult
  ) => void | Promise<void>;
}

export default function WorkflowForm({
  formKey,
  options = {},
  directory = [],
  onSaved,
}: WorkflowFormProps) {
  const [warnings, setWarnings] = useState<string[]>([]);
  const workflow = getWorkflow(formKey);
  const previewOnly = !workflow.ready && process.env.NODE_ENV === 'development' && formKey === 'intake';

  async function handleSubmit(
    submission: DynamicSubmission
  ) {
    if (!workflow.ready) {
      throw new Error(
        `${workflow.label} is not enabled yet.`
      );
    }

    setWarnings([]);
    const result = await executeWorkflow(
      formKey,
      submission,
      { ...options, ...(formKey === 'intake' && submission.existingPackageId !== undefined ? { existingPackageId: submission.existingPackageId } : {}) }
    );

    setWarnings(result.warnings ?? []);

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
        directory={directory}
        submitLabel="Submit"
      />
    </div>
  );
}
