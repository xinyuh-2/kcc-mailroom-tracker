'use client';

import { useId } from 'react';
import type { FormField } from '@/types/formConfig';

export interface DynamicFieldProps {
  field: FormField;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
  disabled?: boolean;
}

export default function DynamicField({ field, value, onChange, error, disabled = false }: DynamicFieldProps) {
  const id = useId();
  if (!field.visible) return null;
  const options = [...field.options].filter(o => o.active).sort((a, b) => a.display_order - b.display_order);
  const text = typeof value === 'string' ? value : '';
  const selected = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  const cls = `w-full rounded-lg border px-3 py-2 bg-white text-gray-900 disabled:opacity-60 ${error ? 'border-red-500' : 'border-gray-300'}`;
  const common = { id, disabled, 'aria-invalid': Boolean(error), 'aria-describedby': `${id}-description`, required: field.required };
  const placeholder = field.placeholder ?? undefined;
  if (field.field_type === 'divider') return <hr className="my-4 border-gray-300" />;
  if (field.field_type === 'instructions') return <div className="rounded-lg bg-gray-100 p-3 text-sm"><p className="font-medium">{field.field_label}</p>{field.help_text && <p className="whitespace-pre-wrap">{field.help_text}</p>}</div>;
  let control;
  switch (field.field_type) {
    case 'dropdown':
      control = <select {...common} className={cls} value={text} onChange={e => onChange(e.target.value || null)}><option value="">{placeholder ?? 'Select an option'}</option>{text && !options.some(o => o.value === text) && <option value={text} disabled>Unavailable selection</option>}{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
      break;
    case 'radio':
      control = <div role="radiogroup" aria-labelledby={`${id}-label`} aria-required={field.required}>{options.map(o => <label key={o.value} className="flex items-center gap-2 py-1"><input type="radio" name={id} value={o.value} checked={text === o.value} disabled={disabled} onChange={() => onChange(o.value)} />{o.label}</label>)}</div>;
      break;
    case 'multi_select':
      control = <div role="group" aria-labelledby={`${id}-label`}>{options.map(o => <label key={o.value} className="flex items-center gap-2 py-1"><input type="checkbox" checked={selected.includes(o.value)} disabled={disabled} onChange={e => onChange(e.target.checked ? [...selected, o.value] : selected.filter(v => v !== o.value))} />{o.label}</label>)}</div>;
      break;
    case 'checkbox': case 'boolean':
      control = <select {...common} className={cls} value={typeof value === 'boolean' ? String(value) : ''} onChange={e => onChange(e.target.value === '' ? null : e.target.value === 'true')}><option value="">Select yes or no</option><option value="true">Yes</option><option value="false">No</option></select>;
      break;
    case 'textarea':
      control = <textarea {...common} className={cls} rows={3} placeholder={placeholder} value={text} onChange={e => onChange(e.target.value)} />;
      break;
    case 'number': case 'decimal':
      control = <input {...common} className={cls} type="number" step={field.field_type === 'decimal' ? 'any' : '1'} inputMode={field.field_type === 'decimal' ? 'decimal' : 'numeric'} placeholder={placeholder} value={typeof value === 'number' && Number.isFinite(value) ? value : ''} onChange={e => onChange(e.target.value === '' || !Number.isFinite(e.target.valueAsNumber) ? null : e.target.valueAsNumber)} />;
      break;
    case 'timestamp':
      control = <p className="rounded-lg bg-gray-100 p-3 text-sm">Automatically recorded when submitted.</p>;
      break;
    case 'photo': case 'signature': case 'file': case 'staff_selector': case 'security_guard_selector': case 'package_selector':
      control = <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{field.field_type === 'package_selector' ? 'Custom package selection is not supported.' : 'This field requires its specialized component.'}</p>;
      break;
    default: {
      const type = field.field_type === 'datetime' ? 'datetime-local' : ['email', 'date', 'time'].includes(field.field_type) ? field.field_type : field.field_type === 'phone' ? 'tel' : 'text';
      const inputMode = field.keyboard_type === 'default' ? undefined : field.keyboard_type;
      control = <input {...common} className={cls} type={type} inputMode={inputMode} placeholder={placeholder} value={text} onChange={e => onChange(e.target.value)} />;
    }
  }
  return <div className="space-y-1"><label id={`${id}-label`} htmlFor={id} className="block text-sm font-medium">{field.field_label}{field.required && <span className="text-red-600"> *</span>}</label>{control}<div id={`${id}-description`}>{field.help_text && <p className="text-xs text-gray-500">{field.help_text}</p>}{error && <p role="alert" className="text-sm text-red-600">{error}</p>}</div></div>;
}
