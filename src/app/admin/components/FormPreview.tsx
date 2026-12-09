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

type PreviewValue = string | boolean | string[];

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
    'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';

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

      case 'boolean':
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

            {field.field_label}{field.required && <span className="text-red-600">*</span>}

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

      case 'qr_code':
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

      case 'security_guard_selector':
      case 'staff_selector':
        return (
          <select
            id={field.id}
            className={inputClass}
            disabled
          >
            <option>{field.field_type === 'security_guard_selector' ? 'Select security guard' : 'Select staff member'}</option>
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

      case 'instructions':
        return <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{field.help_text || field.field_label}</p>;
      case 'divider':
        return <hr className="my-2 border-slate-200" />;
      case 'file':
        return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">Choose attachment <span className="block text-xs text-slate-400">Upload disabled in preview</span></div>;
      case 'timestamp':
        return <div className="rounded-xl bg-slate-100 p-3 text-sm text-slate-500">Automatically recorded on submission</div>;
      case 'radio':
      case 'multi_select': {
        const current = values[field.field_key] ?? field.default_value;
        const selected = Array.isArray(current) ? current : [];
        return <div className="space-y-2">{getOptions(field.id).map(option => <label key={option.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm"><input type={field.field_type === 'radio' ? 'radio' : 'checkbox'} name={field.id} checked={field.field_type === 'radio' ? value === option.option_value : selected.includes(option.option_value)} onChange={e => setValue(field.field_key, field.field_type === 'radio' ? option.option_value : e.target.checked ? [...selected, option.option_value] : selected.filter(v => v !== option.option_value))}/>{option.option_label}</label>)}{getOptions(field.id).length === 0 && <p className="text-sm text-slate-500">No options configured</p>}</div>;
      }
      // STANDARD INPUTS

      default:
        return (
          <input
            id={field.id}
            type={
              field.field_type === 'phone'
                ? 'tel'
                : field.field_type === 'decimal' ? 'number'
                : field.field_type === 'datetime' ? 'datetime-local'
                : ['number', 'email', 'date', 'time'].includes(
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
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
        <div><h3 className="font-semibold">Live preview</h3><p className="text-xs text-slate-500">Employee view · current draft</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1">
            {(['desktop', 'mobile'] as const).map(mode => <button key={mode} type="button" aria-pressed={device === mode} onClick={() => setDevice(mode)} className={`rounded-md px-3 py-2 text-xs font-medium capitalize ${device === mode ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>{mode}</button>)}
          </div>
          <button type="button" onClick={() => setValues({})} className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100">Reset</button>
        </div>
      </div>
      <div className="bg-slate-100 p-3 sm:p-6">
        <div className={`mx-auto w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${device === 'mobile' ? 'max-w-[390px]' : 'max-w-3xl'}`}>
          <header className="border-b border-slate-100 p-5 sm:p-7">
            <div className="mb-3 inline-flex rounded-xl bg-blue-50 p-3 text-blue-700"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg></div>
            <h2 className="text-2xl font-bold tracking-tight">{formName}</h2>
            <p className="mt-2 text-xs text-slate-500">Fields marked <span className="text-red-600">*</span> are required.</p>
          </header>
          <div className="space-y-7 p-5 sm:p-7">
            {visibleSections.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Add a visible section to start building your form.</div>}
            {visibleSections.map((section, index) => (
              <section key={section.id} className={index ? 'space-y-4 border-t border-slate-200 pt-6' : 'space-y-4'}>
                <div><h3 className="text-base font-semibold tracking-tight">{section.section_name}</h3>{section.description && <p className="mt-1 text-sm text-slate-500">{section.description}</p>}</div>
                {getFields(section.id).length === 0 && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No visible fields yet.</p>}
                <div className={`grid gap-x-4 gap-y-5 ${device === 'mobile' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  {getFields(section.id).map(field => (
                    <div key={field.id} className={`min-w-0 space-y-2 ${device === 'desktop' && field.settings.layout_width !== 'half' ? 'sm:col-span-2' : ''}`}>
                      {!['checkbox','boolean','instructions','divider'].includes(field.field_type) && <label htmlFor={field.id} className="block text-sm font-semibold text-slate-700">{field.field_label}{field.required && <span className="ml-1 text-red-600">*</span>}</label>}
                      {renderField(field)}
                      {field.help_text && field.field_type !== 'instructions' && <p className="text-xs leading-relaxed text-slate-500">{field.help_text}</p>}
                    </div>
                  ))}
                </div>
              </section>
            ))}
            <button type="button" disabled className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white opacity-80">Submit form</button>
          </div>
        </div>
      </div>
      <p className="border-t border-slate-200 px-4 py-3 text-center text-xs text-slate-500">Preview only. No records, uploads or emails are saved.</p>
    </div>
  );
}
