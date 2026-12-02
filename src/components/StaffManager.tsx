
'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface MailroomStaff {
  id: string;
  name: string;
  position: string;
  active: boolean;
}

const POSITIONS = [
  'Student Assistant',
  'Mailroom Staff',
  'Faculty',
  'Staff',
  'Administration',
  'Supervisor',
  'Manager',
  'Other',
];

export default function StaffManager() {
  const [staff, setStaff] = useState<MailroomStaff[]>([]);
  const [newName, setNewName] = useState('');
  const [newPosition, setNewPosition] = useState('');
  const [customPosition, setCustomPosition] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const [editingStaff, setEditingStaff] =
    useState<MailroomStaff | null>(null);

  async function loadStaff() {
    setLoading(true);
    setErrorMessage('');

    const { data, error } = await supabase
      .from('mailroom_staff')
      .select('id, name, position, active')
      .order('active', { ascending: false })
      .order('name', { ascending: true });

    if (error) {
      setErrorMessage(
        'Error loading staff: ' + error.message
      );
    } else {
      setStaff(data || []);
    }

    setLoading(false);
  }

  useEffect(() => {
    void loadStaff();
  }, []);

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();

    const name = newName.trim();

    const position =
      newPosition === 'Other'
        ? customPosition.trim()
        : newPosition;

    if (!name || !position) {
      alert('Please enter a staff name and position.');
      return;
    }

    setSaving(true);

    try {
      const { error } = await supabase
        .from('mailroom_staff')
        .insert({
          name,
          position,
          active: true,
        });

      if (error) throw error;

      setNewName('');
      setNewPosition('');
      setCustomPosition('');

      await loadStaff();
    } catch (error) {
      alert(
        'Error adding staff: ' +
          (error instanceof Error
            ? error.message
            : (error as { message?: string })?.message ||
              String(error))
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteStaff(member: MailroomStaff) {
    if (!confirm(`Permanently delete "${member.name}" from the staff roster? This cannot be undone.`)) return;
    setSaving(true);
    try {
      const { error, count } = await supabase
        .from('mailroom_staff')
        .delete({ count: 'exact' })
        .eq('id', member.id);
      if (error) throw error;
      if (count !== 1) throw new Error('Staff record was not deleted. Check your permissions.');
      await loadStaff();
    } catch (error) {
      alert('Error deleting staff: ' + ((error as { message?: string })?.message || String(error)));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();

    if (!editingStaff) return;

    const name = editingStaff.name.trim();
    const position = editingStaff.position.trim();

    if (!name || !position) {
      alert('Name and position are required.');
      return;
    }

    setSaving(true);

    try {
      const { error, count } = await supabase
        .from('mailroom_staff')
        .update(
          {
            name,
            position,
          },
          { count: 'exact' }
        )
        .eq('id', editingStaff.id);

      if (error) throw error;

      if (count !== 1) {
        throw new Error(
          'Staff record was not updated. Check your permissions.'
        );
      }

      setEditingStaff(null);
      await loadStaff();
    } catch (error) {
      alert(
        'Error saving staff: ' +
          (error as { message?: string })?.message
      );
    } finally {
      setSaving(false);
    }
  }

  const activeCount = staff.filter(
    (member) => member.active
  ).length;

  const inactiveCount = staff.filter(
    (member) => !member.active
  ).length;

  return (
    <section className="bg-white p-6 rounded-xl shadow border border-gray-200 space-y-5">

      {/* Header */}

      <div className="border-b pb-3">
        <h2 className="text-lg font-extrabold text-gray-900">
          Mailroom Staff Roster
        </h2>

        <p className="text-sm font-medium text-gray-600">
          Manage staff shown in the Intake and Delivery dropdowns.
        </p>
      </div>

      {/* Statistics */}

      <div className="grid grid-cols-3 gap-3">

        <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
          <p className="text-xs font-bold text-gray-500 uppercase">
            Total Staff
          </p>

          <p className="text-2xl font-extrabold text-gray-900">
            {staff.length}
          </p>
        </div>

        <div className="bg-green-50 border border-green-200 rounded-lg p-3">
          <p className="text-xs font-bold text-green-700 uppercase">
            Active
          </p>

          <p className="text-2xl font-extrabold text-green-700">
            {activeCount}
          </p>
        </div>

        <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
          <p className="text-xs font-bold text-gray-500 uppercase">
            Inactive
          </p>

          <p className="text-2xl font-extrabold text-gray-600">
            {inactiveCount}
          </p>
        </div>

      </div>

      {/* Add Staff Form */}

      <form
        onSubmit={handleAddStaff}
        className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3"
      >
        <h3 className="font-extrabold text-gray-900">
          Add Staff Member
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">
              Staff Name *
            </label>

            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Enter staff name"
              required
              className="w-full p-2.5 text-base border-2 border-gray-300 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">
              Position *
            </label>

            <select
              value={newPosition}
              onChange={(e) =>
                setNewPosition(e.target.value)
              }
              required
              className="w-full p-2.5 text-base border-2 border-gray-300 rounded-lg font-semibold bg-white focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select position</option>

              {POSITIONS.map((position) => (
                <option key={position} value={position}>
                  {position}
                </option>
              ))}
            </select>
          </div>

        </div>

        {newPosition === 'Other' && (
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">
              Custom Position *
            </label>

            <input
              type="text"
              value={customPosition}
              onChange={(e) =>
                setCustomPosition(e.target.value)
              }
              placeholder="Enter position"
              required
              className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-sm"
        >
          {saving ? 'Saving...' : '+ Add Staff Member'}
        </button>

      </form>

      {/* Error Message */}

      {errorMessage && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      {/* Staff List */}

      <div>
        <h3 className="font-extrabold text-gray-900 mb-3">
          Current Staff
        </h3>

        {loading ? (
          <p className="text-sm font-semibold text-gray-500">
            Loading staff...
          </p>
        ) : staff.length === 0 ? (
          <p className="text-sm font-semibold text-gray-500">
            No staff records available.
          </p>
        ) : (
          <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg">

            {staff.map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >

                <div>
                  <p className="font-bold text-gray-900">
                    {member.name}
                  </p>

                  <p className="text-sm font-medium text-gray-600">
                    {member.position}
                  </p>

                  <span
                    className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                      member.active
                        ? 'bg-green-100 text-green-700'
                        : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {member.active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <div className="flex gap-2">

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      setEditingStaff({ ...member })
                    }
                    className="px-3 py-2 text-xs font-bold rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void handleDeleteStaff(member)
                    }
                    className="px-3 py-2 text-xs font-bold rounded-lg bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    Delete
                  </button>

                </div>

              </li>
            ))}

          </ul>
        )}
      </div>

      {/* Edit Staff Modal */}

      {editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">

          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4"
          >

            <h2 className="text-xl font-extrabold text-gray-900">
              Edit Staff Member
            </h2>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">
                Staff Name
              </label>

              <input
                type="text"
                value={editingStaff.name}
                onChange={(e) =>
                  setEditingStaff({
                    ...editingStaff,
                    name: e.target.value,
                  })
                }
                required
                className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">
                Position
              </label>

              <input
                type="text"
                list="staff-position-options"
                value={editingStaff.position}
                onChange={(e) =>
                  setEditingStaff({
                    ...editingStaff,
                    position: e.target.value,
                  })
                }
                required
                className="w-full p-2.5 border-2 border-gray-300 rounded-lg font-semibold"
              />

              <datalist id="staff-position-options">
                {POSITIONS.filter(
                  (position) => position !== 'Other'
                ).map((position) => (
                  <option
                    key={position}
                    value={position}
                  />
                ))}
              </datalist>
            </div>

            <div className="flex justify-end gap-2 pt-3">

              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingStaff(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 font-bold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>

            </div>

          </form>

        </div>
      )}

    </section>
  );
}
