'use client';

import { useState } from 'react';

interface AddSectionEditorProps {
  saving: boolean;

  onAdd: (
    sectionName: string,
    description?: string
  ) => Promise<boolean>;
}

export default function AddSectionEditor({
  saving,
  onAdd,
}: AddSectionEditorProps) {
  const [expanded, setExpanded] = useState(false);

  const [sectionName, setSectionName] =
    useState('');

  const [description, setDescription] =
    useState('');

  const [localError, setLocalError] =
    useState('');

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

  function resetForm() {
    setSectionName('');
    setDescription('');
    setLocalError('');
    setExpanded(false);
  }

  async function handleCreate() {
    if (saving) return;

    const name = sectionName.trim();

    setLocalError('');

    if (!name) {
      setLocalError('Section name is required.');
      return;
    }

    try {
      const created = await onAdd(
        name,
        description.trim()
      );

      if (created) {
        resetForm();
      } else {
        setLocalError(
          'Unable to create section. Check the editor error message.'
        );
      }
    } catch {
      setLocalError(
        'Unable to create section. Please try again.'
      );
    }
  }

  return (
    <div className="rounded-xl border bg-white">

      {/* ADD SECTION BUTTON */}

      <button
        type="button"
        disabled={saving}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
      >
        <span>+ Add Custom Section</span>

        <span>{expanded ? '−' : '+'}</span>
      </button>

      {/* SECTION CREATION FORM */}

      {expanded && (
        <div className="space-y-4 border-t p-4">

          <div>
            <h3 className="font-semibold text-gray-900">
              Create Custom Section
            </h3>

            <p className="mt-1 text-xs text-gray-500">
              New sections will appear at the bottom
              of the current form.
            </p>
          </div>

          {localError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              {localError}
            </div>
          )}

          {/* SECTION NAME */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Section Name
              <span className="ml-1 text-red-500">
                *
              </span>
            </label>

            <input
              className={inputClass}
              value={sectionName}
              maxLength={100}
              disabled={saving}
              placeholder="e.g. Special Instructions"
              onChange={(event) =>
                setSectionName(event.target.value)
              }
            />
          </div>

          {/* DESCRIPTION */}

          <div>
            <label className="mb-1 block text-sm font-medium">
              Description (optional)
            </label>

            <textarea
              className={inputClass}
              rows={3}
              maxLength={500}
              value={description}
              disabled={saving}
              placeholder="Describe the purpose of this section..."
              onChange={(event) =>
                setDescription(event.target.value)
              }
            />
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
                saving || !sectionName.trim()
              }
              onClick={() => void handleCreate()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {saving
                ? 'Creating...'
                : 'Create Section'}
            </button>

          </div>

        </div>
      )}

    </div>
  );
}
