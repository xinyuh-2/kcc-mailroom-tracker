'use client';

import { useMemo, useRef, useState } from 'react';
import type { FormConfiguration, FormField } from '@/types/formConfig';

type Values = Record<string, unknown>;
type Errors = Record<string, string>;
const displayOnly = new Set(['instructions', 'divider', 'timestamp']);
const missing = (v: unknown) => v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);

function defaults(fields: FormField[]): Values {
  return Object.fromEntries(fields.filter(f => !displayOnly.has(f.field_type)).map(f => [f.field_key, f.default_value ?? null]));
}

function validateField(f: FormField, v: unknown): string | undefined {
  if (displayOnly.has(f.field_type)) return;
  if (missing(v)) return f.required ? `${f.field_label} is required.` : undefined;
  const active = new Set(f.options.filter(o => o.active).map(o => o.value));
  const invalid = `${f.field_label} contains an invalid value.`;
  switch (f.field_type) {
    case 'number': case 'decimal':
      if (typeof v !== 'number' || !Number.isFinite(v)) return invalid;
      break;
    case 'checkbox': case 'boolean':
      if (typeof v !== 'boolean') return invalid;
      break;
    case 'dropdown': case 'radio':
      if (typeof v !== 'string' || !active.has(v)) return invalid;
      break;
    case 'multi_select':
      if (!Array.isArray(v) || v.some(x => typeof x !== 'string' || !active.has(x))) return invalid;
      break;
    case 'photo': case 'signature': case 'file': {
      const configured = Number(f.settings.max_files ?? 4);
      const max = f.field_type === 'signature' ? 1 : Math.min(10, Math.max(1, Number.isFinite(configured) ? Math.floor(configured) : 4));
      if (!Array.isArray(v) || v.length > max || v.some(x => typeof x !== 'string' || !x.trim())) return invalid;
      break;
    }
    case 'staff_selector': case 'security_guard_selector':
      if (typeof v !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return invalid;
      break;
      case 'package_selector': {
  if (!f.is_system) {
    return 'Custom package selection is not supported yet.';
  }

  if (
    !Array.isArray(v) ||
    v.some(
      item =>
        typeof item !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item)
    )
  ) {
    return invalid;
  }

  if (new Set(v).size !== v.length) {
    return 'Duplicate package selections are not allowed.';
  }

  if (
    f.settings.multiple === false &&
    v.length > 1
  ) {
    return 'Select only one package.';
  }

  break;
}
    default:
      if (typeof v !== 'string') return invalid;
      if (f.field_type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return invalid;
      if (f.field_type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return invalid;
      if (f.field_type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v)) return invalid;
      if (f.field_type === 'datetime' && !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v)) return invalid;
  }
}

// Mount the consuming form with a key containing form_key and version.
// This prevents values from an old configuration being submitted under a new version.
export function useDynamicForm(
  configuration: FormConfiguration | null,
  includeSystemFields = false
){
const fields = useMemo(
  () =>
    (configuration?.sections ?? [])
      .filter(s => s.visible)
      .sort((a, b) => a.display_order - b.display_order)
      .flatMap(s =>
        s.fields
          .filter(
            f =>
              f.visible &&
              (includeSystemFields || !f.is_system)
          )
          .sort((a, b) => a.display_order - b.display_order)
      ),
  [configuration, includeSystemFields]
);
  const [overrides, setOverrides] = useState<Values>({});
  const [errors, setErrors] = useState<Errors>({});
  const submissionRef = useRef<string | null>(null);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [initialConfigKey] = useState(() => configuration ? `${configuration.form_key}:${configuration.version}` : null);
  const configKey = configuration ? `${configuration.form_key}:${configuration.version}` : null;
  const values = useMemo(() => ({ ...defaults(fields), ...overrides }), [fields, overrides]);

  function setValue(key: string, value: unknown) {
    if (!fields.some(f => f.field_key === key && !displayOnly.has(f.field_type))) return;
    setOverrides(prev => ({ ...prev, [key]: value }));
    setErrors(prev => { const next = { ...prev }; delete next[key]; return next; });
  }

  function validate(): boolean {
    const next: Errors = {};
    if (!configuration?.enabled || configKey !== initialConfigKey) next._form = 'Form configuration changed or is unavailable. Reload the form.';
    for (const f of fields) {
      const error = validateField(f, values[f.field_key]);
      if (error) next[f.field_key] = error;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function getSubmissionId(): string {
    if (submissionRef.current) return submissionRef.current;
    const id = crypto.randomUUID();
    submissionRef.current = id;
    setSubmissionId(id);
    return id;
  }

  function prepareSubmission() {
  if (!validate() || !configuration) return null;

  const systemValues: Values = {};
  const customValues: Values = {};

  for (const field of fields) {
    if (displayOnly.has(field.field_type)) continue;

    const value = missing(values[field.field_key])
      ? null
      : values[field.field_key];

    if (field.is_system) {
      systemValues[field.field_key] = value;
    } else {
      customValues[field.field_key] = value;
    }
  }

  const payload = {
    p_configuration_version: configuration.version,
    p_submission_id: getSubmissionId(),
    p_custom_values: customValues,
  };

  if (includeSystemFields) {
    return {
      ...payload,
      p_system_values: systemValues,
    };
  }

  return payload;
}

  function reset() {
    setOverrides({});
    setErrors({});
    submissionRef.current = null;
    setSubmissionId(null);
  }

  return { fields, values, errors, submissionId, setValue, validate, getSubmissionId, prepareSubmission, reset };
}
