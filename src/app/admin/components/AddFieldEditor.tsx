'use client';

import { useState } from 'react';

type CustomFieldType =
  | 'text'
  | 'number'
  | 'email'
  | 'phone'
  | 'dropdown'
  | 'textarea'
  | 'checkbox'
  | 'date';

interface AddFieldEditorProps {
  sectionId: string;
  sectionVisible: boolean;
  saving: boolean;

  onAdd: (
    sectionId: string,
    fieldLabel: string,
    fieldType: CustomFieldType,
    required: boolean
  ) => Promise<boolean>;
}

const FIELD_TYPES: {
  value: CustomFieldType;
  label: string;
}[] = [
  { value: 'text', label: 'Text Input' },
  { value: 'number', label: 'Number Input' },
  { value: 'email', label: 'Email Address' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'dropdown', label: 'Dropdown Menu' },
  { value: 'textarea', label: 'Long Text' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'date', label: 'Date Picker' },
];

export default function AddFieldEditor({
  sectionId,
  sectionVisible,
  saving,
  onAdd,
}: AddFieldEditorProps) {
  const [expanded, setExpanded] = useState(false);

  const [fieldLabel, setFieldLabel] =
    useState('');

  const [fieldType, setFieldType] =
    useState<CustomFieldType>('text');

  const [required, setRequired] =
    useState(false);

  const [localError, setLocalError] =
    useState('');

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

  function resetForm() {
    setFieldLabel('');
    setFieldType('text');
    setRequired(false);
    setLocalError('');
    setExpanded(false);
  }

  async function handleCreate() {
    if (saving) return;

    const label = fieldLabel.trim();

    setLocalError('');

    if (!label) {
      setLocalError('Field label is required.');
      return;
    }

    try {
      const created = await onAdd(
        sectionId,
        label,
        fieldType,
        sectionVisible && required
      );

      if (created) {
        resetForm();
      } else {
        setLocalError(
          'Unable to create field. Check the editor error message.'
        );
      }
    } catch {
      setLocalError(
        'Unable to create field. Please try again.'
      );
    }
  }

  function renderPreview() {
    switch (fieldType) {
      case 'textarea':
        return (
          <textarea
            className={inputClass}
            rows={3}
            placeholder="Enter text..."
          />
        );

      case 'dropdown':
        return (
          <select
            className={inputClass}
            disabled
          >
            <option>
              Options configured after creation
            </option>
          </select>
        );

      case 'checkbox':
        return (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" />
            {fieldLabel || 'Checkbox'}
          </label>
        );

      case 'date':
        return (
          <input
            type="date"
            className={inputClass}
          />
        );

      default:
        return (
          <input
            type={
              fieldType === 'phone'
                ? 'tel'
                : fieldType
            }
            className={inputClass}
            placeholder={`Enter ${
              fieldLabel.toLowerCase() || 'value'
            }...`}
          />
        );
    }
  }

  return (
    <div className="rounded-lg border border-dashed border-blue-300 bg-white">

      {/* ADD FIELD BUTTON */}

      <button
        type="button"
        disabled={saving}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between rounded-lg px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
      >
        <span>+ Add Custom Field</span>

        <span>{expanded ? '−' : '+'}</span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t p-4">

          <h4 className="font-semibold text-gray-900">
            Create Custom Field
          </h4>

          {localError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              {localError}
            </div>
          )}

          {/* FIELD LABEL */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Field Label
              <span className="ml-1 text-red-500">
                *
              </span>
            </label>

            <input
              className={inputClass}
              value={fieldLabel}
              maxLength={100}
              disabled={saving}
              placeholder="e.g. Department Contact"
              onChange={(event) =>
                setFieldLabel(event.target.value)
              }
            />
          </div>

          {/* FIELD TYPE */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Field Type
            </label>

            <select
              className={inputClass}
              value={fieldType}
              disabled={saving}
              onChange={(event) =>
                setFieldType(
                  event.target.value as CustomFieldType
                )
              }
            >
              {FIELD_TYPES.map((type) => (
                <option
                  key={type.value}
                  value={type.value}
                >
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          {/* REQUIRED STATUS */}

          <label className="flex items-center gap-2 text-sm">

            <input
              type="checkbox"
              checked={sectionVisible && required}
              disabled={saving || !sectionVisible}
              onChange={(event) =>
                setRequired(event.target.checked)
              }
            />

            Required field

          </label>

          {!sectionVisible && (
            <p className="text-xs text-amber-700">
              Required fields cannot be created
              inside hidden sections.
            </p>
          )}

          {/* DROPDOWN NOTICE */}

          {fieldType === 'dropdown' && (
            <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
              After creating this field, use the
              Dropdown Options editor to add
              available choices.
            </div>
          )}

          {/* INPUT PREVIEW */}

          <div className="space-y-2 rounded-lg border bg-gray-50 p-3">

            <p className="text-xs font-semibold text-gray-500">
              INPUT PREVIEW
            </p>

            {fieldType !== 'checkbox' && (
              <label className="block text-sm font-medium">

                {fieldLabel || 'Field Label'}

                {sectionVisible && required && (
                  <span className="ml-1 text-red-500">
                    *
                  </span>
                )}

              </label>
            )}

            {renderPreview()}

          </div>

          {/* ACTION BUTTONS */}

          <div className="flex justify-end gap-2 border-t pt-3">

            <button
              type="button"
              disabled={saving}
              onClick={resetForm}
              className="rounded-lg border px-4 py-2 text-sm"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={
                saving || !fieldLabel.trim()
              }
              onClick={() => void handleCreate()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {saving
                ? 'Creating...'
                : 'Create Field'}
            </button>

          </div>

        </div>
      )}

    </div>
  );
}
