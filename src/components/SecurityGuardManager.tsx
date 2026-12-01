'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface SecurityGuard {
  id: string;
  name: string;
  active: boolean;
}

export default function SecurityGuardManager() {
  const [guards, setGuards] = useState<SecurityGuard[]>([]);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadGuards() {
    const { data, error } = await supabase
      .from('security_guards')
      .select('id, name, active')
      .order('name', { ascending: true });

    if (!error && data) {
      setGuards(data);
    }
  }

  useEffect(() => {
    void loadGuards();
  }, []);

  async function handleAddGuard(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    setSaving(true);
    const { error } = await supabase
      .from('security_guards')
      .upsert({ name: trimmed, active: true }, { onConflict: 'name' });

    setSaving(false);

    if (error) {
      alert('Error adding security guard: ' + error.message);
      return;
    }

    setNewName('');
    await loadGuards();
  }

  async function handleDeleteGuard(id: string, name: string) {
    if (!confirm(`Remove "${name}" from the security guard dropdown?`)) return;

    const { error } = await supabase.from('security_guards').delete().eq('id', id);
    if (error) {
      alert('Error removing guard: ' + error.message);
      return;
    }

    await loadGuards();
  }

  return (
    <section className="bg-white p-6 rounded-xl shadow border border-gray-200 space-y-4">
      <div className="border-b pb-2">
        <h2 className="text-lg font-extrabold text-gray-900">Security Guard Roster</h2>
        <p className="text-sm font-medium text-gray-600">
          Add or remove names shown in the Security Guard intake dropdown.
        </p>
      </div>

      <form onSubmit={handleAddGuard} className="flex gap-2.5">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="e.g. Officer K. Tanaka"
          required
          className="flex-1 p-2.5 text-base border-2 border-gray-300 rounded-lg font-semibold focus:border-blue-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-sm"
        >
          {saving ? 'Adding...' : 'Add Guard'}
        </button>
      </form>

      {guards.length === 0 ? (
        <p className="text-sm text-gray-500 font-semibold">No security guards added yet.</p>
      ) : (
        <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg">
          {guards.map((guard) => (
            <li key={guard.id} className="flex items-center justify-between px-4 py-2.5">
              <span className="font-bold text-gray-900">{guard.name}</span>
              <button
                type="button"
                onClick={() => void handleDeleteGuard(guard.id, guard.name)}
                className="text-xs font-bold text-red-700 hover:text-red-900 underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}