'use client';

import { useEffect, useRef, useState } from 'react';
import {
  cameraEnabled,
  disconnectCamera,
  type CameraSession
} from '@/lib/companionCamera';

import type { FormConfiguration } from '@/types/formConfig';
import type { DirectoryEntry } from '@/types/mailroom';

import { useDynamicForm } from '@/hooks/useDynamicForm';

import DynamicSection from './DynamicSection';
import DynamicField, {
  type DynamicFieldProps,
} from './DynamicField';

import DynamicRosterField from './DynamicRosterField';
import DynamicMediaField from './DynamicMediaField';
import DynamicBarcodeField from './DynamicBarcodeField';
import DynamicTrackingCheck from './DynamicTrackingCheck';
import DynamicDirectoryField from './DynamicDirectoryField';
import IntakeRequests, {type RequestRow} from './IntakeRequests';
import DynamicUnattendedSelector, { type UnattendedReport } from './DynamicUnattendedSelector';

import DynamicPackageSelector, {
  type SelectablePackage,
} from './DynamicPackageSelector';

// --------------------------------------------------
// Types
// --------------------------------------------------

export interface DynamicSubmission {
  p_configuration_version: number;
  p_submission_id: string;
  p_custom_values: Record<string, unknown>;
  p_system_values?: Record<string, unknown>;
  intakeRequestId?: string;
  existingPackageId?: string | null;
  recipientName?: string;
  packageIds?: string[];
}

export interface DynamicFormProps {
  configuration: FormConfiguration | null;
  onSubmit: (submission: DynamicSubmission) => Promise<void>;
  disabled?: boolean;
  submitLabel?: string;
  includeSystemFields?: boolean;
  directory?: DirectoryEntry[];
  previewOnly?: boolean;
  engine?: 'legacy' | 'universal';
}

// --------------------------------------------------
// Main component
// --------------------------------------------------

export default function DynamicForm(
  props: DynamicFormProps
) {
  const original = props.configuration;
  // Adapt the legacy guard dropdown to the live roster for system values only.
  const config: FormConfiguration | null = original?.form_key === 'security_guard' && props.includeSystemFields ? {
    ...original,
    sections: original.sections.map(section => ({ ...section, fields: section.fields.map(field => field.is_system && field.field_key === 'received_by' ? { ...field, field_type: 'security_guard_selector' as const } : field) }))
  } : original;

  if (!config?.enabled) {
    return (
      <p role="alert" className="text-sm text-red-600">
        Published form configuration is unavailable.
      </p>
    );
  }

  return (
    <ConfiguredForm
      key={`${config.form_key}:${config.version}`}
      {...props}
      configuration={config}
    />
  );
}

// --------------------------------------------------
// Configured form
// --------------------------------------------------

function ConfiguredForm({
  configuration,
  onSubmit,
  disabled = false,
  submitLabel = 'Submit',
  includeSystemFields = false,
  directory = [],
  previewOnly = false,
  engine = 'legacy',
}: DynamicFormProps & {
  configuration: FormConfiguration;
}) {
  const form = useDynamicForm(
    configuration,
    includeSystemFields
  );

  const [selectedPackages, setSelectedPackages] = useState<SelectablePackage[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [resetKey, setResetKey] = useState(0);

  const [cameraSession, setCameraSession] =
    useState<CameraSession | null>(null);

  const cameraRef = useRef<CameraSession | null>(null);

  function updateCameraSession(s: CameraSession | null) {
    cameraRef.current = s;
    setCameraSession(s);
  }

  useEffect(() => {
    return () => {
      if (cameraRef.current) {
        void disconnectCamera(cameraRef.current).catch(() => {});
      }
    };
  }, []);
  const [request,setRequest]=useState<RequestRow|null>(null);
  const [selectedReport, setSelectedReport] = useState<UnattendedReport | null>(null);
  const showUnattended = includeSystemFields && configuration.form_key === 'intake';

  const [signatureResetKey, setSignatureResetKey] =
    useState(0);

  const submitLock = useRef(false);

  const busyFields = useRef<Set<string>>(
    new Set()
  );

  const blocked =
    disabled || saving || uploading;

  // --------------------------------------------------
  // Media upload state
  // --------------------------------------------------

  function setMediaBusy(
    key: string,
    busy: boolean
  ) {
    if (busy) {
      busyFields.current.add(key);
    } else {
      busyFields.current.delete(key);
    }

    setUploading(
      busyFields.current.size > 0
    );
  }

  // --------------------------------------------------
  // Populate a system field
  // --------------------------------------------------

  function populateSystemField(
    key: string,
    value: string | null
  ) {
    const field = form.fields.find(
      item =>
        item.field_key === key &&
        item.is_system
    );

    if (!field) return;

    // Prevent invalid dropdown values.
    if (
      field.field_type === 'dropdown' &&
      value &&
      !field.options.some(
        option =>
          option.active &&
          option.value === value
      )
    ) {
      form.setValue(key, null);
      return;
    }

    form.setValue(key, value || null);
  }

  // --------------------------------------------------
  // Package selection
  // --------------------------------------------------

  function handlePackagesChange(
    packages: SelectablePackage[]
  ) {
    setSelectedPackages(packages);
    const first = packages[0];

    const email =
      packages.find(
        pkg => pkg.recipient_email
      )?.recipient_email ?? '';

    // Delivery recipient information
    if (
      configuration.form_key === 'delivery'
    ) {
      populateSystemField(
        'recipient_email',
        email
      );
    }

    // External pickup recipient information
    if (
      configuration.form_key === 'external_pickup'
    ) {
      populateSystemField(
        'addressee_name',
        first?.recipient_name ?? null
      );

      populateSystemField(
        'email',
        email
      );

      populateSystemField(
        'building',
        first?.building ?? null
      );

      populateSystemField(
        'room_number',
        first?.room_number ?? null
      );
    }

    // Invalidate signatures whenever the
    // selected package batch changes.
    for (const field of form.fields) {
      if (field.field_type === 'signature') {
        form.setValue(
          field.field_key,
          null
        );
      }
    }

    setSignatureResetKey(
      previous => previous + 1
    );

    setSuccess(false);
    setMessage('');
  }

  // --------------------------------------------------
  // Recipient directory autocomplete
  // --------------------------------------------------

  function handleRecipientSelect(
    entry: DirectoryEntry
  ) {
    const mappings: Record<
      string,
      string | null
    > = {
      recipient_name: entry.name,
      recipient_email: entry.email,
      building: entry.building ?? null,
      room_number: entry.room_number ?? null,
      recipient_position: entry.position ?? null,
    };

    for (
      const [key, value] of Object.entries(mappings)
    ) {
      populateSystemField(key, value);
    }

    setSuccess(false);
    setMessage('');
  }

  // --------------------------------------------------
  // Dynamic field renderer
  // --------------------------------------------------

  function handleReportSelect(report: UnattendedReport | null) {
    if (blocked || submitLock.current || busyFields.current.size) return;
    form.reset();
    setResetKey(n => n + 1);
    setSelectedReport(report);
    setSuccess(false);
    setMessage('');
  }

  function handleRecipientEdited() {
    for (const key of [
      'recipient_email',
      'building',
      'room_number',
      'recipient_position',
    ]) {
      populateSystemField(key, null);
    }
    setSuccess(false);
    setMessage('');
  }

  function renderField(
    props: DynamicFieldProps
  ) {
    const type = props.field.field_type;
    if (
  previewOnly &&
  ['photo', 'signature', 'file'].includes(type)
) {
  return (
    <div className="rounded-lg border bg-slate-50 p-3">
      <p className="text-sm font-medium">
        {props.field.field_label}
      </p>
      <p className="text-xs text-slate-500">
        Attachments are disabled in preview mode.
      </p>
    </div>
  );
}

    // Recipient directory autocomplete
    if (
      includeSystemFields &&
      configuration.form_key === 'intake' &&
      props.field.is_system &&
      props.field.field_key === 'recipient_name' &&
      type === 'text'
    ) {
      return (
        <DynamicDirectoryField
          {...props}
          directory={directory}
          onSelectRecipient={handleRecipientSelect}
          onRecipientEdited={handleRecipientEdited}
        />
      );
    }

    // Barcode and QR code scanner
    if (
      type === 'barcode' ||
      type === 'qr_code'
    ) {
      return (
        <div className="space-y-2">
          <DynamicBarcodeField {...props} />
          {includeSystemFields && configuration.form_key === 'intake' &&
            props.field.is_system && props.field.field_key === 'tracking_number' && (
              <DynamicTrackingCheck
                tracking={typeof props.value === 'string' ? props.value : ''}
                carrier={form.values.carrier}
                excludeId={selectedReport?.id}
              />
            )}
        </div>
      );
    }

    // Package selector
    if (
      includeSystemFields &&
      props.field.is_system &&
      type === 'package_selector'
    ) {
      return (
        <DynamicPackageSelector
          {...props}
          onPackagesChange={handlePackagesChange}
        />
      );
    }

    // Staff and security guard selectors
    if (
      type === 'staff_selector' ||
      type === 'security_guard_selector'
    ) {
      return (
        <DynamicRosterField
          {...props}
        />
      );
    }

    // Photos, signatures and attachments
    if (
      type === 'photo' ||
      type === 'signature' ||
      type === 'file'
    ) {
      return (
        <DynamicMediaField
          key={
            type === 'signature'
              ? `${props.field.field_key}:${signatureResetKey}`
              : props.field.field_key
          }
          {...props}
          formKey={configuration.form_key}
          engine={engine}
          getSubmissionId={form.getSubmissionId}
          companion={
            cameraEnabled &&
            !previewOnly &&
            engine === 'legacy' &&
            configuration.form_key === 'intake' &&
            props.field.is_system &&
            props.field.field_key === 'intake_photos' &&
            type === 'photo'
              ? {
                  session: cameraSession,
                  onSession: updateCameraSession,
                  draftKey:
                    String(resetKey) + ':' +
                    String(form.values.tracking_number ?? ''),
                  ready:
                    typeof form.values.tracking_number === 'string' &&
                    form.values.tracking_number.trim().length > 0,
                  canAccept: () =>
                    !disabled &&
                    !previewOnly &&
                    !submitLock.current &&
                    busyFields.current.size === 0
                }
              : undefined
          }
          onBusyChange={busy =>
            setMediaBusy(
              props.field.field_key,
              busy
            )
          }
        />
      );
    }

    // Standard configurable fields
    return (
      <DynamicField
        {...props}
      />
    );
  }

  // --------------------------------------------------
  // Form submission
  // --------------------------------------------------

 async function submit() {
  if (
    previewOnly ||
    disabled ||
    submitLock.current ||
    busyFields.current.size > 0
  ) {
    return;
  }

    setMessage('');
    setSuccess(false);

    if (configuration.form_key === 'external_pickup' && !selectedPackages.length) {
      setMessage('Select at least one pending package.');
      return;
    }
    const payload =
      form.prepareSubmission();

    if (!payload) return;

    submitLock.current = true;
    setSaving(true);

    try {
      await onSubmit({ ...payload, ...(showUnattended && request ? {intakeRequestId:request.request_id}:{}), ...(configuration.form_key === 'external_pickup' ? { packageIds: selectedPackages.map(pkg => pkg.id) } : {}), ...(configuration.form_key === 'delivery' ? { recipientName: selectedPackages[0]?.recipient_name ?? '' } : {}), ...(configuration.form_key === 'intake' && selectedReport ? { existingPackageId: selectedReport.id } : {}) });
      setRequest(null);
      setSelectedReport(null);
      setSelectedPackages([]);

      // Reset only after successful submission.
      form.reset();

      setResetKey(
        previous => previous + 1
      );

      setSuccess(true);
    } catch (err) {
      setMessage(
        err &&
          typeof err === 'object' &&
          'message' in err
          ? String(err.message)
          : 'Submission failed. Please try again.'
      );
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  // --------------------------------------------------
  // Visible sections
  // --------------------------------------------------

  const sections = configuration.sections
    .filter(
      section =>
        section.visible &&
        section.fields.some(
          field =>
            field.visible &&
            (
              includeSystemFields ||
              !field.is_system
            )
        )
    )
    .sort(
      (a, b) =>
        a.display_order - b.display_order
    );

  // --------------------------------------------------
  // Form interface
  // --------------------------------------------------

  return (
    <div
      className="space-y-4"
      aria-busy={saving || uploading}
    >
      {showUnattended && !previewOnly && !selectedReport &&
        <IntakeRequests selected={request} disabled={blocked} choose={next=>{
          if(blocked || submitLock.current || busyFields.current.size) return;
          if(!window.confirm('Change the intake source and clear unsaved entries?')) return;
          handleReportSelect(null);
          setRequest(next);
        }}/>}
      {showUnattended && !request && <DynamicUnattendedSelector selected={selectedReport} onSelect={handleReportSelect} disabled={blocked} />}
      {showUnattended && <div className="rounded-lg border bg-slate-50 p-3 text-sm">
        <strong>Internal Tracking Number</strong>
        <p>{selectedReport ? selectedReport.internal_tracking_number || 'Not assigned' : 'Generated automatically when saved.'}</p>
      </div>}
      {includeSystemFields && configuration.form_key === 'external_pickup' && !form.fields.some(f => f.is_system && f.field_type === 'package_selector') && (
        <DynamicPackageSelector
          key={`external-packages:${resetKey}`}
          field={{ field_key: 'package_ids', field_label: 'Packages for pickup', field_type: 'package_selector', keyboard_type: 'default', validation_type: 'none', required: true, visible: true, is_system: true, display_order: 0, default_value: null, settings: { multiple: true }, options: [], placeholder: null, help_text: null }}
          value={selectedPackages.map(pkg => pkg.id)}
          onChange={() => {}}
          onPackagesChange={handlePackagesChange}
          disabled={blocked}
        />
      )}
      {/* Configurable form sections */}

      <div
        key={resetKey}
        className="space-y-4"
      >
        {sections.map(section => (
          <DynamicSection
            key={section.section_key}
            section={section}
            values={form.values}
            errors={form.errors}
            onChange={form.setValue}
            disabled={blocked}
            renderField={renderField}
            includeSystemFields={includeSystemFields}
          />
        ))}
      </div>

      {/* Form validation errors */}

      {form.errors._form && (
        <p
          role="alert"
          className="text-sm text-red-600"
        >
          {form.errors._form}
        </p>
      )}

      {/* Submission errors */}

      {message && (
        <p
          role="alert"
          className="text-sm text-red-600"
        >
          {message}
        </p>
      )}

      {/* Success message */}

      {success && (
        <p
          role="status"
          className="text-sm text-green-700"
        >
          Saved successfully.
        </p>
      )}

      {/* Submit button */}

      <button
        type="button"
        disabled={blocked || previewOnly}
        onClick={() => void submit()}
        className="w-full rounded-lg bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {saving
          ? 'Saving…'
          : uploading
            ? 'Uploading attachments…'
            : submitLabel}
      </button>
    </div>
  );
}
