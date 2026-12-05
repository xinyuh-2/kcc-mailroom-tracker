
'use client';

import { useState } from 'react';

interface DeleteConfigButtonProps {
  itemName: string;
  itemType: 'field' | 'section';
  saving: boolean;
  blocked?: boolean;
  blockedReason?: string;
  onDelete: () => Promise<boolean>;
}

export default function DeleteConfigButton({
  itemName,
  itemType,
  saving,
  blocked = false,
  blockedReason,
  onDelete,
}: DeleteConfigButtonProps) {
  const [confirming, setConfirming] =
    useState(false);

  const [localError, setLocalError] =
    useState('');

  async function handleDelete() {
    if (saving || blocked) return;

    setLocalError('');

    try {
      const deleted = await onDelete();

      if (deleted) {
        setConfirming(false);
      } else {
        setLocalError(
          `Unable to delete this ${itemType}.`
        );
      }
    } catch {
      setLocalError(
        `Unable to delete this ${itemType}.`
      );
    }
  }

  if (blocked) {
    return (
      <p className="text-xs text-gray-500">
        {blockedReason ||
          `This ${itemType} cannot be deleted.`}
      </p>
    );
  }

  return (
    <div className="mt-3">

      {!confirming ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => setConfirming(true)}
          className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          Delete {itemType}
        </button>
      ) : (
        <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3">

          <p className="text-sm font-semibold text-red-800">
            Delete {itemName}?
          </p>

          <p className="text-xs text-red-700">
            This will remove the {itemType} from
            the current configuration draft.
            Previously published versions will
            remain unchanged.
          </p>

          {localError && (
            <p
              role="alert"
              className="text-xs text-red-700"
            >
              {localError}
            </p>
          )}

          <div className="flex justify-end gap-2">

            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setConfirming(false);
                setLocalError('');
              }}
              className="rounded-lg border bg-white px-3 py-2 text-xs"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDelete()}
              className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {saving
                ? 'Deleting...'
                : 'Confirm Delete'}
            </button>

          </div>
        </div>
      )}

    </div>
  );
}
