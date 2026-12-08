'use client';

import { useState } from 'react';

import type {
  FormFieldRow,
  FormSectionRow,
  KeyboardType,
  ValidationType,
} from '@/types/formConfig';

type FieldChanges = Partial<
  Pick<
    FormFieldRow,
    | 'field_label'
    | 'placeholder'
    | 'help_text'
    | 'keyboard_type'
    | 'validation_type'
    | 'display_order'
    | 'section_id'
  >
>;

interface FieldSettingsEditorProps {
  field: FormFieldRow;
  sections: FormSectionRow[];
  saving: boolean;

  onUpdate: (
    fieldId: string,
    changes: FieldChanges
  ) => Promise<boolean>;
}

const KEYBOARD_OPTIONS: {
  value: KeyboardType;
  label: string;
}[] = [
  { value: 'default', label: 'Standard Keyboard' },
  { value: 'numeric', label: 'Numeric Keypad' },
  { value: 'decimal', label: 'Decimal Keypad' },
  { value: 'email', label: 'Email Keyboard' },
  { value: 'tel', label: 'Phone Keypad' },
  { value: 'url', label: 'Website Keyboard' },
];

const VALIDATION_OPTIONS: {
  value: ValidationType;
  label: string;
}[] = [
  { value: 'none', label: 'No Additional Validation' },
  { value: 'digits_only', label: 'Digits Only' },
  { value: 'alphanumeric', label: 'Letters and Numbers' },
  { value: 'email', label: 'Valid Email Address' },
  { value: 'phone', label: 'Valid Phone Number' },
];

export default function FieldSettingsEditor({
  field,
  sections,
  saving,
  onUpdate,
}: FieldSettingsEditorProps) {

  const [expanded, setExpanded] = useState(false);

  const [fieldLabel, setFieldLabel] = useState(field.field_label);

  const [placeholder, setPlaceholder] = useState(
    field.placeholder || ''
  );

  const [helpText, setHelpText] = useState(
    field.help_text || ''
  );

  const [keyboardType, setKeyboardType] =
    useState<KeyboardType>(field.keyboard_type);

  const [validationType, setValidationType] =
    useState<ValidationType>(field.validation_type);

  const [displayOrder, setDisplayOrder] =
    useState(String(field.display_order));

  const [sectionId, setSectionId] =
    useState(field.section_id);

  const [localError, setLocalError] =
    useState('');

  const supportsKeyboard = [
    'text',
    'number',
    'email',
    'phone',
    'textarea',
    'barcode',
  ].includes(field.field_type);

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

  async function handleSave() {

    setLocalError('');

    if (!fieldLabel.trim()) {
      setLocalError('Field label cannot be empty.');
      return;
    }

    const order = Number(displayOrder);

    if (
      !displayOrder.trim() ||
      !Number.isSafeInteger(order) ||
      order < 0 ||
      order > 2147483647
    ) {
      setLocalError(
        'Display order must be a valid non-negative integer.'
      );
      return;
    }

    const targetSection = sections.find(
      (section) => section.id === sectionId
    );

    if (!targetSection) {
      setLocalError('Please select a valid section.');
      return;
    }

    if (field.required && !targetSection.visible) {
      setLocalError(
        'Required fields cannot be moved into hidden sections.'
      );
      return;
    }

    const changes: FieldChanges = {
      field_label: fieldLabel.trim(),
      display_order: order,
      section_id: sectionId,
    };

    if (supportsKeyboard) {
      changes.placeholder =
        placeholder.trim() || null;

      changes.keyboard_type = keyboardType;

      // Keep system field validation unchanged
      // until operational forms are connected.
      if (!field.is_system) {
        changes.validation_type = validationType;
      }
    }

    changes.help_text = helpText.trim() || null;

    await onUpdate(field.id, changes);
  }

  function resetSettings() {
    setFieldLabel(field.field_label);
    setPlaceholder(field.placeholder || '');
    setHelpText(field.help_text || '');
    setKeyboardType(field.keyboard_type);
    setValidationType(field.validation_type);
    setDisplayOrder(String(field.display_order));
    setSectionId(field.section_id);
    setLocalError('');
  }

  return (
    <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50">

      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between p-3 text-sm font-semibold"
      >
        Advanced Field Settings

        <span>{expanded ? '−' : '+'}</span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t p-3">

          {localError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              {localError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Field Label
            </label>
            <input
              className={inputClass}
              value={fieldLabel}
              disabled={saving}
              onChange={(event) => setFieldLabel(event.target.value)}
            />
            <p className="mt-1 text-xs text-gray-500">
              Display name shown to employees. The underlying field key stays unchanged.
            </p>
          </div>

          {supportsKeyboard && (
            <>

              {/* PLACEHOLDER */}

              <div>
                <label className="mb-1 block text-sm font-medium">
                  Placeholder
                </label>

                <input
                  className={inputClass}
                  value={placeholder}
                  disabled={saving}
                  placeholder="Enter placeholder text..."
                  onChange={(event) =>
                    setPlaceholder(event.target.value)
                  }
                />

                <p className="mt-1 text-xs text-gray-500">
                  Example text shown inside the input.
                </p>
              </div>

              {/* KEYBOARD TYPE */}

              <div>
                <label className="mb-1 block text-sm font-medium">
                  Keyboard Type
                </label>

                <select
                  className={inputClass}
                  value={keyboardType}
                  disabled={saving}
                  onChange={(event) =>
                    setKeyboardType(
                      event.target.value as KeyboardType
                    )
                  }
                >
                  {KEYBOARD_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>

                <p className="mt-1 text-xs text-gray-500">
                  Controls the suggested keyboard on
                  phones and tablets.
                </p>
              </div>

              {/* VALIDATION */}

              <div>
                <label className="mb-1 block text-sm font-medium">
                  Validation Rule
                </label>

                <select
                  className={inputClass}
                  value={validationType}
                  disabled={saving || field.is_system}
                  onChange={(event) =>
                    setValidationType(
                      event.target.value as ValidationType
                    )
                  }
                >
                  {VALIDATION_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>

                <p className="mt-1 text-xs text-gray-500">
                  {field.is_system
                    ? 'System validation is protected for now.'
                    : 'Defines which input values are accepted.'}
                </p>
              </div>

            </>
          )}

          {/* HELP TEXT */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Help Text
            </label>

            <textarea
              className={inputClass}
              rows={2}
              value={helpText}
              disabled={saving}
              placeholder="Instructions for employees..."
              onChange={(event) =>
                setHelpText(event.target.value)
              }
            />
          </div>

          {/* MOVE FIELD */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Parent Section
            </label>

            <select
              className={inputClass}
              value={sectionId}
              disabled={saving}
              onChange={(event) =>
                setSectionId(event.target.value)
              }
            >
              {sections.map((section) => (
                <option
                  key={section.id}
                  value={section.id}
                  disabled={
                    field.required && !section.visible
                  }
                >
                  {section.section_name}
                  {!section.visible ? ' (Hidden)' : ''}
                </option>
              ))}
            </select>

            <p className="mt-1 text-xs text-gray-500">
              Move this field to another section.
            </p>
          </div>

          {/* DISPLAY ORDER */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Display Order
            </label>

            <input
              type="number"
              min={0}
              step={1}
              className={inputClass}
              value={displayOrder}
              disabled={saving}
              onChange={(event) =>
                setDisplayOrder(event.target.value)
              }
            />

            <p className="mt-1 text-xs text-gray-500">
              Smaller numbers appear first.
            </p>
          </div>

          {/* ACTION BUTTONS */}

          <div className="flex justify-end gap-2 border-t pt-3">

            <button
              type="button"
              disabled={saving}
              onClick={resetSettings}
              className="rounded-lg border px-4 py-2 text-sm"
            >
              Reset
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>

          </div>

        </div>
      )}

    </div>
  );
}
