'use client';

import type { ReactNode } from 'react';
import type { FormSection } from '@/types/formConfig';
import DynamicField, {
  type DynamicFieldProps,
} from './DynamicField';

export interface DynamicSectionProps {
  section: FormSection;
  values: Record<string, unknown>;
  errors?: Record<string, string>;
  onChange: (fieldKey: string, value: unknown) => void;
  disabled?: boolean;
  renderField?: (props: DynamicFieldProps) => ReactNode;
  includeSystemFields?: boolean;
}

export default function DynamicSection({
  section,
  values,
  errors = {},
  onChange,
  disabled = false,
  renderField,
  includeSystemFields = false,
}: DynamicSectionProps) {
  if (!section.visible) return null;

  const fields = section.fields
    .filter(
      field =>
        field.visible &&
        (includeSystemFields || !field.is_system)
    )
    .sort(
      (a, b) => a.display_order - b.display_order
    );

  if (!fields.length) return null;

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-4 rounded-xl border border-gray-200 p-4"
    >
      <legend className="px-2 text-base font-semibold">
        {section.section_name}
      </legend>

      {section.description && (
        <p className="text-sm text-gray-500 whitespace-pre-wrap">
          {section.description}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fields.map(field => {
          const props: DynamicFieldProps = {
            field,
            value: values[field.field_key],
            onChange: value =>
              onChange(field.field_key, value),
            error: errors[field.field_key],
            disabled,
          };

          return (
            <div
              key={field.field_key}
              className={
                field.settings?.layout_width === 'half'
                  ? 'min-w-0'
                  : 'min-w-0 sm:col-span-2'
              }
            >
              {renderField
                ? renderField(props)
                : <DynamicField {...props} />}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}