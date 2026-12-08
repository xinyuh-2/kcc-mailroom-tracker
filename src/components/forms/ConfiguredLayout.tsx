'use client';

import type { ReactNode } from 'react';
import type {
  FormConfiguration,
  FormField,
} from '@/types/formConfig';

interface ConfiguredLayoutProps {
  configuration: FormConfiguration;
  renderSystemField: (field: FormField) => ReactNode;
  renderCustomField: (field: FormField) => ReactNode;
  disabled?: boolean;
}

export default function ConfiguredLayout({
  configuration,
  renderSystemField,
  renderCustomField,
  disabled = false,
}: ConfiguredLayoutProps) {
  const sections = [...configuration.sections]
    .filter(section => section.visible)
    .sort((a, b) => a.display_order - b.display_order);

  return (
    <div className="min-w-0 w-full space-y-4 sm:space-y-5">
      {sections.map(section => {
        const fields = [...section.fields]
          .filter(field => field.visible)
          .sort((a, b) => a.display_order - b.display_order);

        if (fields.length === 0) return null;

        return (
          <fieldset
            key={section.section_key}
            disabled={disabled}
            className="min-w-0 w-full rounded-xl border border-gray-200 p-2 sm:p-4"
          >
            <legend className="max-w-full px-1 sm:px-2 text-base sm:text-lg font-semibold break-words">
              {section.section_name}
            </legend>

            {section.description && (
              <p className="mb-4 text-sm text-gray-500">
                {section.description}
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {fields.map(field => {
                const content = field.is_system
                  ? renderSystemField(field)
                  : renderCustomField(field);

                if (content == null || content === false) {
                  return null;
                }

                const halfWidth =
                  field.settings?.layout_width === 'half';

                return (
                  <div
                    key={field.field_key}
                    className={
                      halfWidth
                        ? 'min-w-0'
                        : 'min-w-0 sm:col-span-2'
                    }
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
