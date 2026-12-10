import { supabase } from '@/lib/supabase';

export interface RecordLinks {
  packageId: string;
  deliveryId?: string | null;
  externalPickupId?: string | null;
}
export interface SavedField {
  id: string;
  form_key: string;
  configuration_version: number;
  section_name: string;
  section_key: string;
  field_key: string;
  field_label: string;
  field_type: string;
  field_value: unknown;
}
export const mediaTypes = new Set(['signature', 'photo', 'file']);
export function formatValue(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(formatValue).join(', ') || '—';
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return typeof obj.name === 'string' ? obj.name + (obj.position ? ` (${obj.position})` : '') : JSON.stringify(value);
  }
  return String(value);
}
export async function loadRecordFields({packageId, deliveryId, externalPickupId}: RecordLinks): Promise<SavedField[]> {
        const links = [{column: 'package_id', id: packageId}, ...(deliveryId ? [{column: 'delivery_id', id: deliveryId}] : []), ...(externalPickupId ? [{column: 'external_pickup_id', id: externalPickupId}] : [])];
        const rows: SavedField[] = [];
        for (const link of links) {
          for (let offset = 0; ; offset += 200) {
            const {data, error} = await supabase.from('custom_field_values').select('id,form_key,configuration_version,section_name,section_key,field_key,field_label,field_type,field_value').eq(link.column, link.id).order('created_at').order('id').range(offset, offset + 199);
            if (error) throw new Error(error.message);
            rows.push(...((data ?? []) as SavedField[]));
            if (!data || data.length < 200) break;
          }
        }
  // Universal snapshots are authoritative for matching custom fields.
  // Keep legacy-only fields and records intact.
  for (const link of links) {
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await supabase.from('universal_submission_records')
        .select('id,form_key,configuration_version,configuration_snapshot,field_values')
        .eq(link.column, link.id).order('submitted_at').order('id').range(offset, offset + 99);
      if (error) throw new Error(error.message);
      for (const record of data ?? []) {
        const snapshot = record.configuration_snapshot;
        const values = record.field_values;
        if (!Array.isArray(snapshot?.sections) || !values || typeof values !== 'object') continue;
        for (const section of snapshot.sections) {
          if (!Array.isArray(section.fields)) continue;
          for (const field of section.fields) {
            if (!Object.prototype.hasOwnProperty.call(values, field.field_key)) continue;
            if (['instructions', 'divider'].includes(field.field_type)) continue;
            // Avoid repeating fields already present in legacy operational columns.
            // Include all custom fields and system fields without a legacy mapping.
            if (field.is_system && !['photo', 'signature', 'file'].includes(field.field_type)) continue;
            const saved: SavedField = {
              id: `${record.id}:${field.field_key}`, form_key: record.form_key,
              configuration_version: record.configuration_version,
              section_name: section.section_name, section_key: section.section_key,
              field_key: field.field_key, field_label: field.field_label,
              field_type: field.field_type, field_value: values[field.field_key],
            };
            const duplicate = rows.findIndex(r => r.form_key === saved.form_key && r.configuration_version === saved.configuration_version && r.field_key === saved.field_key && JSON.stringify(r.field_value) === JSON.stringify(saved.field_value));
            if (duplicate < 0) rows.push(saved);
          }
        }
      }
      if (!data || data.length < 100) break;
    }
  }
  return rows;
}
export function groupRecordFields(fields: SavedField[]) {
  const groups = new Map<string, {key: string; title: string; fields: SavedField[]}>();
  for (const field of fields) {
    const key = JSON.stringify([field.form_key, field.configuration_version, field.section_key]);
    let group = groups.get(key);
    if (!group) {
      group = {key, title: `${field.form_key.replaceAll('_', ' ')} · ${field.section_name} · v${field.configuration_version}`, fields: []};
      groups.set(key, group);
    }
    group.fields.push(field);
  }
  return [...groups.values()];
}
export function attachmentPaths(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string' && v.length > 0);
}
