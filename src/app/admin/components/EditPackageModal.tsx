'use client';

import DynamicRecordEditor from '@/components/records/DynamicRecordEditor';
import DynamicRecordViewer from '@/components/records/DynamicRecordViewer';
import type { FormEvent } from 'react';

import type {
  AdminPackageRow,
  PackageStatus,
} from '../types';

interface EditPackageModalProps {
  editingPkg: AdminPackageRow | null;

  setEditingPkg: (
    pkg: AdminPackageRow | null
  ) => void;

  savingEdit: boolean;

  handleSaveEdit: (
    e: FormEvent<HTMLFormElement>
  ) => Promise<void>;
}

export default function EditPackageModal({
  editingPkg,
  setEditingPkg,
  savingEdit,
  handleSaveEdit,
}: EditPackageModalProps) {

  // Hide modal when no package is being edited
  if (!editingPkg) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">

      <form
        onSubmit={handleSaveEdit}
        className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
      >

        {/* Modal Title */}
        <h2 className="text-lg font-extrabold text-gray-900">
          Edit Package #{editingPkg.tracking_number}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

          {/* Tracking Number */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Tracking Number
            </label>

            <input
              type="text"
              value={editingPkg.tracking_number || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  tracking_number: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
              required
            />
          </div>

          {/* Package Status */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Status
            </label>

            <select
              value={editingPkg.status || 'Pending'}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  status: e.target.value as PackageStatus,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold bg-white"
            >
              <option value="Pending">
               Pending
               </option>

            <option value="Delivered">
            Delivered
            </option>

            <option value="Unattended">
            Unattended
            </option>
            </select>
            </div>

        {/* Recipient Name */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Recipient Name
            </label>

            <input
              type="text"
              value={editingPkg.recipient_name || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  recipient_name: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
            />
          </div>

          {/* Recipient Email */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Recipient Email
            </label>

            <input
              type="email"
              value={editingPkg.recipient_email || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  recipient_email: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
            />
          </div>

          {/* Building */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Building
            </label>

            <input
              type="text"
              value={editingPkg.building || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  building: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
            />
          </div>

          {/* Room Number */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Room Number
            </label>

            <input
              type="text"
              value={editingPkg.room_number || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  room_number: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
            />
          </div>

          {/* Received By */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Received By
            </label>

            <input
              type="text"
              value={editingPkg.received_by || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  received_by: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
            />
          </div>

          {/* Delivered By */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Delivered By
            </label>

            <input
              type="text"
              value={editingPkg.delivered_by || ''}
              onChange={(e) =>
                setEditingPkg({
                  ...editingPkg,
                  delivered_by: e.target.value,
                })
              }
              className="w-full p-2 border rounded-lg font-semibold"
            />
          </div>
           {/* Picked Up By */}
<div>
  <label className="block text-xs font-bold text-gray-700 mb-1">
    Picked Up By
  </label>

  <input
    type="text"
    value={editingPkg.picked_up_by || ''}
    onChange={(e) =>
      setEditingPkg({
        ...editingPkg,
        picked_up_by: e.target.value,
      })
    }
    className="w-full p-2 border rounded-lg font-semibold"
  />
</div>

        </div>

        {/* Public Notes */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">
            Public Notes
          </label>

          <textarea
            value={editingPkg.notes || ''}
            onChange={(e) =>
              setEditingPkg({
                ...editingPkg,
                notes: e.target.value,
              })
            }
            rows={2}
            className="w-full p-2 border rounded-lg font-semibold"
          />
        </div>

        {/* Manager-Only Comment */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">
            Manager-Only Comment
          </label>

          <textarea
            value={editingPkg.manager_notes || ''}
            onChange={(e) =>
              setEditingPkg({
                ...editingPkg,
                manager_notes: e.target.value,
              })
            }
            rows={2}
            className="w-full p-2 border rounded-lg font-semibold"
          />
        </div>

        <DynamicRecordEditor key={editingPkg.id} packageId={editingPkg.id} deliveryId={editingPkg.delivery_id} externalPickupId={editingPkg.external_pickup_id}/>
        <DynamicRecordViewer packageId={editingPkg.id} deliveryId={editingPkg.delivery_id} externalPickupId={editingPkg.external_pickup_id}/>
        {/* Modal Actions */}
        <div className="flex justify-end gap-2 pt-2">

          <button
            type="button"
            onClick={() => setEditingPkg(null)}
            className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 font-bold text-sm"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={savingEdit}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-sm"
          >
            {savingEdit
              ? 'Saving...'
              : 'Save Changes'}
          </button>

        </div>

      </form>

    </div>
  );
}
