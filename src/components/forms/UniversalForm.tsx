'use client';

import type { DirectoryEntry } from '@/types/mailroom';
import { useFormConfiguration } from '@/hooks/useFormConfiguration';
import DynamicForm, {
  type DynamicSubmission,
} from './DynamicForm';

interface UniversalFormProps {
  formKey: string;
  onSubmit: (submission: DynamicSubmission) => Promise<void>;
  disabled?: boolean;
  previewOnly?: boolean;
  engine?: 'legacy' | 'universal';
  directory?: DirectoryEntry[];
  submitLabel?: string;
}

export default function UniversalForm({
  formKey,
  onSubmit,
  disabled = false,
  previewOnly = false,
  engine = 'legacy',
  directory = [],
  submitLabel = 'Submit',
}: UniversalFormProps) {
  const {
    configuration,
    loading,
    error,
    refresh,
  } = useFormConfiguration(formKey);

  if (loading) {
    return (
      <div className="p-6 text-center text-slate-500">
        Loading form...
      </div>
    );
  }

  if (error || !configuration) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4">
        <p className="font-medium text-red-700">
          Unable to load form
        </p>

        <p className="mt-1 text-sm text-red-600">
          {error ?? 'No published configuration found.'}
        </p>

        <button
          type="button"
          onClick={refresh}
          className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          {configuration.form_name}
        </h2>

        {configuration.description && (
          <p className="mt-1 text-sm text-slate-500">
            {configuration.description}
          </p>
        )}
      </div>

      <DynamicForm
        key={`${formKey}:${configuration.version}`}
        configuration={configuration}
        includeSystemFields={true}
        onSubmit={onSubmit}
        disabled={disabled}
        previewOnly={previewOnly}
        engine={engine}
        directory={directory}
        submitLabel={submitLabel}
      />
    </div>
  );
}