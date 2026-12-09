
'use client';

import { useId, useRef, useState } from 'react';
import type { DirectoryEntry } from '@/types/mailroom';
import type { DynamicFieldProps } from './DynamicField';

interface DynamicDirectoryFieldProps
  extends DynamicFieldProps {
  directory: DirectoryEntry[];
  onSelectRecipient: (entry: DirectoryEntry) => void;
  onRecipientEdited?: () => void;
}

export default function DynamicDirectoryField({
  field,
  value,
  onChange,
  error,
  disabled = false,
  directory,
  onSelectRecipient,
  onRecipientEdited,
}: DynamicDirectoryFieldProps) {
  const id = useId();

  const selectedName = useRef<string | null>(null);
  const [open, setOpen] = useState(false);

  const inputValue =
    typeof value === 'string' ? value : '';

  const query = inputValue.trim().toLowerCase();

  const matches =
    query.length >= 2
      ? directory
          .filter(entry =>
            [
              entry.name,
              entry.email,
              entry.building,
              entry.room_number,
            ].some(item =>
              item?.toLowerCase().includes(query)
            )
          )
          .slice(0, 8)
      : [];

  function selectRecipient(entry: DirectoryEntry) {
    if (disabled) return;

    selectedName.current = entry.name;
    onChange(entry.name);
    onSelectRecipient(entry);
    setOpen(false);
  }

  if (!field.visible) return null;

  return (
    <div className="relative space-y-2">
      <label
        htmlFor={id}
        className="block text-sm font-medium"
      >
        {field.field_label}

        {field.required && (
          <span className="text-red-600"> *</span>
        )}
      </label>

      <input
        id={id}
        type="text"
        value={inputValue}
        disabled={disabled}
        autoComplete="off"
        placeholder={
          field.placeholder ||
          'Search or enter recipient name'
        }
        onChange={e => {
          if (selectedName.current !== null && e.target.value !== selectedName.current) {
            selectedName.current = null;
            onRecipientEdited?.();
          }
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="w-full rounded-lg border border-gray-300 px-3 py-2 disabled:bg-gray-100"
      />

      {open &&
        !disabled &&
        query.length >= 2 && (
          <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-md">
            {matches.length > 0 ? (
              matches.map(entry => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() =>
                    selectRecipient(entry)
                  }
                  className="block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-blue-50"
                >
                  <p className="font-medium text-slate-900">
                    {entry.name}
                  </p>

                  <p className="text-sm text-slate-500">
                    {entry.email}
                  </p>

                  {(entry.building ||
                    entry.room_number) && (
                    <p className="text-xs text-slate-500">
                      {[
                        entry.building,
                        entry.room_number,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </button>
              ))
            ) : (
              <p className="px-4 py-3 text-sm text-slate-500">
                No matching recipients.
                Continue entering a new recipient.
              </p>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-full px-4 py-2 text-left text-sm text-blue-700"
            >
              Close suggestions
            </button>
          </div>
        )}

      {field.help_text && (
        <p className="text-xs text-gray-500">
          {field.help_text}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
