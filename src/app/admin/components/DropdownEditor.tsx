'use client';

import { useState } from 'react';
import type {
  FormDropdownOptionRow,
} from '@/types/formConfig';

interface DropdownEditorProps {
  fieldId: string;
  options: FormDropdownOptionRow[];
  saving: boolean;

  onAdd: (
    fieldId: string,
    label: string
  ) => Promise<boolean>;

  onUpdate: (
    optionId: string,
    changes: Partial<
      Pick<
        FormDropdownOptionRow,
        'option_label' | 'display_order' | 'active'
      >
    >
  ) => Promise<boolean>;
}

export default function DropdownEditor({
  fieldId,
  options,
  saving,
  onAdd,
  onUpdate,
}: DropdownEditorProps) {
  const [newOption, setNewOption] = useState('');

  const [editingId, setEditingId] =
    useState<string | null>(null);

  const [editingLabel, setEditingLabel] =
    useState('');

  const sortedOptions = [...options].sort(
    (a, b) =>
      a.display_order - b.display_order ||
      a.id.localeCompare(b.id)
  );

  const activeCount = options.filter(
    (option) => option.active
  ).length;

  async function handleAdd() {
    const label = newOption.trim();

    if (!label || saving) return;

    const added = await onAdd(fieldId, label);

    if (added) {
      setNewOption('');
    }
  }

  async function handleRename(optionId: string) {
    const label = editingLabel.trim();

    if (!label || saving) return;

    const updated = await onUpdate(optionId, {
      option_label: label,
    });

    if (updated) {
      setEditingId(null);
      setEditingLabel('');
    }
  }

  function startEditing(
    option: FormDropdownOptionRow
  ) {
    setEditingId(option.id);
    setEditingLabel(option.option_label);
  }

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

  return (
    <div className="mt-4 space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">

      {/* HEADER */}

      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">
          Dropdown Options
        </h4>

        <span className="text-xs text-gray-500">
          {activeCount} active / {options.length} total
        </span>
      </div>

      <p className="text-xs text-gray-500">
        Rename or deactivate options without
        changing their permanent stored values.
      </p>

      {/* EXISTING OPTIONS */}

      {sortedOptions.length === 0 && (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm text-gray-500">
          No dropdown options yet.
        </div>
      )}

      {sortedOptions.map((option) => (
        <div
          key={option.id}
          className={`space-y-2 rounded-lg border p-3 ${
            option.active
              ? 'bg-white'
              : 'bg-gray-100'
          }`}
        >

          {editingId === option.id ? (
            <div className="flex flex-wrap gap-2">

              <input
                className={inputClass}
                value={editingLabel}
                disabled={saving}
                onChange={(event) =>
                  setEditingLabel(event.target.value)
                }
              />

              <button
                type="button"
                disabled={
                  saving || !editingLabel.trim()
                }
                onClick={() =>
                  void handleRename(option.id)
                }
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                Save
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditingId(null);
                  setEditingLabel('');
                }}
                className="rounded-lg border px-3 py-1.5 text-xs"
              >
                Cancel
              </button>

            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">

              <span
                className={`text-sm font-medium ${
                  option.active
                    ? 'text-gray-900'
                    : 'text-gray-400 line-through'
                }`}
              >
                {option.option_label}
              </span>

              <button
                type="button"
                disabled={saving}
                onClick={() => startEditing(option)}
                className="rounded border px-2 py-1 text-xs hover:bg-gray-100"
              >
                Rename
              </button>

            </div>
          )}

          <div className="text-xs text-gray-400">
            Stored value: {option.option_value}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">

            {/* DISPLAY ORDER */}

            <label className="flex items-center gap-2 text-xs text-gray-600">

              Order

              <input
                key={`${option.id}-${option.display_order}`}
                type="number"
                step={1}
                defaultValue={option.display_order}
                disabled={saving}
                className="w-20 rounded border bg-white px-2 py-1 text-sm"
                onBlur={(event) => {
                  const order =
                    event.target.valueAsNumber;

                  if (
                    !Number.isSafeInteger(order) ||
                    order < 0 ||
                    order > 2147483647
                  ) {
                    event.target.value =
                      String(option.display_order);
                    return;
                  }

                  if (order !== option.display_order) {
                    void onUpdate(option.id, {
                      display_order: order,
                    });
                  }
                }}
              />

            </label>

            {/* ACTIVE STATUS */}

            <label className="flex items-center gap-2 text-xs">

              <input
                type="checkbox"
                checked={option.active}
                disabled={saving}
                onChange={(event) =>
                  void onUpdate(option.id, {
                    active: event.target.checked,
                  })
                }
              />

              Active

            </label>

          </div>

        </div>
      ))}

      {/* ADD NEW OPTION */}

      <div className="flex gap-2">

        <input
          className={inputClass}
          placeholder="Enter new option..."
          value={newOption}
          disabled={saving}
          onChange={(event) =>
            setNewOption(event.target.value)
          }
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleAdd();
            }
          }}
        />

        <button
          type="button"
          disabled={
            saving || !newOption.trim()
          }
          onClick={() => void handleAdd()}
          className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          + Add
        </button>

      </div>

      {/* DROPDOWN PREVIEW */}

      <div className="border-t pt-3">

        <label className="mb-1 block text-xs font-medium text-gray-600">
          Dropdown Preview
        </label>

        <select className={inputClass} defaultValue="">

          <option value="">
            Select an option
          </option>

          {sortedOptions
            .filter((option) => option.active)
            .map((option) => (
              <option
                key={option.id}
                value={option.option_value}
              >
                {option.option_label}
              </option>
            ))}

        </select>

      </div>

    </div>
  );
}
