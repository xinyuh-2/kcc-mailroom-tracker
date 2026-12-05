'use client';

import { useRef, useState } from 'react';
import type { FormConfiguration } from '@/types/formConfig';
import { useDynamicForm } from '@/hooks/useDynamicForm';
import DynamicSection from './DynamicSection';
import DynamicField, { type DynamicFieldProps } from './DynamicField';
import DynamicRosterField from './DynamicRosterField';
import DynamicMediaField from './DynamicMediaField';

export interface DynamicSubmission {
  p_configuration_version: number;
  p_submission_id: string;
  p_custom_values: Record<string, unknown>;
}

export interface DynamicFormProps {
  configuration: FormConfiguration | null;
  onSubmit: (submission: DynamicSubmission) => Promise<void>;
  disabled?: boolean;
  submitLabel?: string;
}

export default function DynamicForm(props: DynamicFormProps) {
  const config = props.configuration;
  if (!config?.enabled) {
    return <p role="alert" className="text-sm text-red-600">Published form configuration is unavailable.</p>;
  }
  return <ConfiguredForm key={`${config.form_key}:${config.version}`} {...props} configuration={config} />;
}

function ConfiguredForm({ configuration, onSubmit, disabled = false, submitLabel = 'Submit' }: DynamicFormProps & { configuration: FormConfiguration }) {
  const form = useDynamicForm(configuration);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const busyFields = useRef(new Set<string>());
  const [uploading, setUploading] = useState(false);
  const submitLock = useRef(false);
  const blocked = disabled || saving || uploading;

  function setMediaBusy(key: string, busy: boolean) {
    if (busy) busyFields.current.add(key);
    else busyFields.current.delete(key);
    setUploading(busyFields.current.size > 0);
  }

  function renderField(props: DynamicFieldProps) {
    const type = props.field.field_type;
    if (type === 'staff_selector' || type === 'security_guard_selector') return <DynamicRosterField {...props} />;
    if (type === 'photo' || type === 'signature' || type === 'file') {
      return <DynamicMediaField {...props} getSubmissionId={form.getSubmissionId} onBusyChange={busy => setMediaBusy(props.field.field_key, busy)} />;
    }
    return <DynamicField {...props} />;
  }

  async function submit() {
    if (disabled || submitLock.current || busyFields.current.size) return;
    setMessage('');
    setSuccess(false);
    const payload = form.prepareSubmission();
    if (!payload) return;
    submitLock.current = true;
    setSaving(true);
    try {
      await onSubmit(payload);
      form.reset();
      setResetKey(n => n + 1);
      setSuccess(true);
    } catch (err) {
      setMessage(err && typeof err === 'object' && 'message' in err ? String(err.message) : 'Submission failed. Please try again.');
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  const sections = configuration.sections.filter(s => s.visible && s.fields.some(f => f.visible && !f.is_system)).sort((a, b) => a.display_order - b.display_order);
  return (
    <div className="space-y-4" aria-busy={saving || uploading}>
      <div key={resetKey} className="space-y-4">
        {sections.map(section => <DynamicSection key={section.section_key} section={section} values={form.values} errors={form.errors} onChange={form.setValue} disabled={blocked} renderField={renderField} />)}
      </div>
      {form.errors._form && <p role="alert" className="text-sm text-red-600">{form.errors._form}</p>}
      {message && <p role="alert" className="text-sm text-red-600">{message}</p>}
      {success && <p role="status" className="text-sm text-green-700">Saved successfully.</p>}
      <button type="button" disabled={blocked} onClick={() => void submit()} className="w-full rounded-lg bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50">
        {saving ? 'Saving…' : uploading ? 'Uploading attachments…' : submitLabel}
      </button>
    </div>
  );
}
