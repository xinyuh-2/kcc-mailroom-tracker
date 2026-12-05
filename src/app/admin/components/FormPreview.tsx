'use client';

import { useState } from 'react';

import type {
  FormSectionRow,
  FormFieldRow,
  FormDropdownOptionRow,
} from '@/types/formConfig';

interface FormPreviewProps {
  formName: string;
  sections: FormSectionRow[];
  fields: FormFieldRow[];
  options: FormDropdownOptionRow[];
}

type PreviewValue = string | boolean;

export default function FormPreview({
  formName,
  sections,
  fields,
  options,
}: FormPreviewProps) {
  const [values, setValues] = useState<
    Record<string, PreviewValue>
  >({});

  const [device, setDevice] = useState<
    'desktop' | 'mobile'
  >('desktop');

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

  const visibleSections = sections
    .filter((section) => section.visible)
    .sort(
      (a, b) =>
        a.display_order - b.display_order ||
        a.id.localeCompare(b.id)
    );

  function getFields(sectionId: string) {
    return fields
      .filter(
        (field) =>
          field.section_id === sectionId &&
          field.visible
      )
      .sort(
        (a, b) =>
          a.display_order - b.display_order ||
          a.id.localeCompare(b.id)
      );
  }

  function getOptions(fieldId: string) {
    return options
      .filter(
        (option) =>
          option.field_id === fieldId &&
          option.active
      )
      .sort(
        (a, b) =>
          a.display_order - b.display_order ||
          a.id.localeCompare(b.id)
      );
  }

  function setValue(
    fieldKey: string,
    value: PreviewValue
  ) {
    setValues((previous) => ({
      ...previous,
      [fieldKey]: value,
    }));
  }

  function getTextValue(field: FormFieldRow) {
    const value =
      values[field.field_key] ??
      field.default_value;

    return typeof value === 'string' ||
      typeof value === 'number'
      ? String(value)
      : '';
  }

  function renderField(field: FormFieldRow) {
    const value = getTextValue(field);

    const inputMode =
      field.keyboard_type === 'default'
        ? undefined
        : field.keyboard_type;

    const placeholder =
      field.placeholder ||
      `Enter ${field.field_label.toLowerCase()}`;

    switch (field.field_type) {

      // DROPDOWN

      case 'dropdown': {
        const fieldOptions = getOptions(field.id);

        return (
          <select
            id={field.id}
            className={inputClass}
            value={value}
            required={field.required}
            onChange={(event) =>
              setValue(
                field.field_key,
                event.target.value
              )
            }
          >
            <option value="">
              {fieldOptions.length
                ? `Select ${field.field_label}`
                : 'No options configured'}
            </option>

            {fieldOptions.map((option) => (
              <option
                key={option.id}
                value={option.option_value}
              >
                {option.option_label}
              </option>
            ))}
          </select>
        );
      }

      // LONG TEXT

      case 'textarea':
        return (
          <textarea
            id={field.id}
            className={inputClass}
            rows={4}
            value={value}
            placeholder={placeholder}
            inputMode={inputMode}
            required={field.required}
            onChange={(event) =>
              setValue(
                field.field_key,
                event.target.value
              )
            }
          />
        );

      // CHECKBOX

      case 'checkbox':
        return (
          <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">

            <input
              id={field.id}
              type="checkbox"
              checked={
                (values[field.field_key] ??
                  field.default_value) === true
              }
              required={field.required}
              onChange={(event) =>
                setValue(
                  field.field_key,
                  event.target.checked
                )
              }
            />

            {field.field_label}

          </label>
        );

      // SIGNATURE

      case 'signature':
        return (
          <div className="space-y-2">

            <div className="flex h-32 items-center justify-center rounded-lg border-2 border-dashed bg-white">

              <span className="text-sm text-gray-400">
                Signature Pad
              </span>

            </div>

            <p className="text-xs text-gray-500">
              Signature placement preview
            </p>

          </div>
        );

      // PHOTOS

      case 'photo':
        return (
          <div className="rounded-lg border-2 border-dashed p-6 text-center">

            <p className="text-sm font-medium">
              Add Photos
            </p>

            <p className="mt-1 text-xs text-gray-500">
              Camera and photo upload area
            </p>

          </div>
        );

      // BARCODE

      case 'barcode':
        return (
          <div className="flex gap-2">

            <input
              id={field.id}
              className={inputClass}
              value={value}
              placeholder={placeholder}
              inputMode={inputMode}
              required={field.required}
              onChange={(event) =>
                setValue(
                  field.field_key,
                  event.target.value
                )
              }
            />

            <button
              type="button"
              disabled
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white opacity-70"
            >
              Scan
            </button>

          </div>
        );

      // STAFF SELECTOR

      case 'staff_selector':
        return (
          <select
            id={field.id}
            className={inputClass}
            disabled
          >
            <option>Select staff member</option>
          </select>
        );

      // PACKAGE SELECTOR

      case 'package_selector':
        return (
          <div className="space-y-2">

            <input
              id={field.id}
              className={inputClass}
              placeholder="Search packages..."
              value={value}
              onChange={(event) =>
                setValue(
                  field.field_key,
                  event.target.value
                )
              }
            />

            <div className="rounded-lg border p-4 text-center text-xs text-gray-500">
              Package search results
            </div>

          </div>
        );

      // STANDARD INPUTS

      default:
        return (
          <input
            id={field.id}
            type={
              field.field_type === 'phone'
                ? 'tel'
                : ['number', 'email', 'date'].includes(
                    field.field_type
                  )
                  ? field.field_type
                  : 'text'
            }
            className={inputClass}
            value={value}
            placeholder={placeholder}
            inputMode={inputMode}
            required={field.required}
            onChange={(event) =>
              setValue(
                field.field_key,
                event.target.value
              )
            }
          />
        );
    }
  }

  return (
    <div className="space-y-4">

      {/* PREVIEW TOOLBAR */}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">

        <div>
          <h3 className="font-semibold">
            Interactive Form Preview
          </h3>

          <p className="text-xs text-gray-500">
            Preview your current configuration draft.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">

          <button
            type="button"
            onClick={() => setDevice('desktop')}
            className={`rounded-lg px-3 py-2 text-sm ${
              device === 'desktop'
                ? 'bg-slate-700 text-white'
                : 'bg-gray-100 text-gray-700'
            }`}
          >
            Desktop
          </button>

          <button
            type="button"
            onClick={() => setDevice('mobile')}
            className={`rounded-lg px-3 py-2 text-sm ${
              device === 'mobile'
                ? 'bg-slate-700 text-white'
                : 'bg-gray-100 text-gray-700'
            }`}
          >
            Mobile
          </button>

          <button
            type="button"
            onClick={() => setValues({})}
            className="rounded-lg border px-3 py-2 text-sm"
          >
            Reset
          </button>

        </div>
      </div>

      {/* PREVIEW NOTICE */}

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
        Preview mode only. No package records,
        emails, signatures, or photos will be saved.
      </div>

      {/* FORM CONTAINER */}

      <div className="rounded-xl bg-gray-100 p-3 sm:p-6">

        <div
          className={`mx-auto w-full space-y-5 rounded-xl border bg-white p-4 shadow-sm ${
            device === 'mobile'
              ? 'max-w-[390px]'
              : 'max-w-5xl'
          }`}
        >

          <div className="border-b pb-4">

            <h2 className="text-xl font-bold">
              {formName}
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Employee form preview
            </p>

          </div>

          {visibleSections.length === 0 && (
            <p className="py-6 text-center text-sm text-gray-500">
              No visible sections.
            </p>
          )}

          {visibleSections.map((section) => {
            const sectionFields =
              getFields(section.id);

            return (
              <section
                key={section.id}
                className="space-y-4 rounded-xl border p-4"
              >

                <div>

                  <h3 className="font-semibold">
                    {section.section_name}
                  </h3>

                  {section.description && (
                    <p className="mt-1 text-xs text-gray-500">
                      {section.description}
                    </p>
                  )}

                </div>

                {sectionFields.length === 0 && (
                  <p className="text-xs text-gray-400">
                    No visible fields.
                  </p>
                )}

                <div
                  className={`grid gap-4 ${
                    device === 'mobile'
                      ? 'grid-cols-1'
                      : 'grid-cols-1 md:grid-cols-2'
                  }`}
                >

                  {sectionFields.map((field) => (
                    <div
                      key={field.id}
                      className={`space-y-1 ${
                        [
                          'textarea',
                          'signature',
                          'photo',
                          'package_selector',
                        ].includes(field.field_type) &&
                        device === 'desktop'
                          ? 'md:col-span-2'
                          : ''
                      }`}
                    >

                      {field.field_type !== 'checkbox' && (
                        <label
                          htmlFor={field.id}
                          className="block text-sm font-medium"
                        >

                          {field.field_label}

                          {field.required && (
                            <span className="ml-1 text-red-500">
                              *
                            </span>
                          )}

                        </label>
                      )}

                      {renderField(field)}

                      {field.help_text && (
                        <p className="text-xs text-gray-500">
                          {field.help_text}
                        </p>
                      )}

                    </div>
                  ))}

                </div>

              </section>
            );
          })}

          <button
            type="button"
            disabled
            className="w-full rounded-lg bg-blue-600 px-4 py-3 font-medium text-white opacity-60"
          >
            Submit — Preview Only
          </button>

        </div>

      </div>

    </div>
  );
}
