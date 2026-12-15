import { supabase } from '@/lib/supabase';
import { loadWorkspaceBindings } from './workspaceBindings';

export type RegistryField = { field_key: string; field_label: string; field_type: string; section: string; visible: boolean };
export type RegistrySource = { id: string; key: string; label: string; version: number; enabled: boolean; fields: RegistryField[] };
type FormRow = { id: string; form_key: string; form_name: string; version: number; published_config: { form_name?: string; enabled?: boolean; sections?: { section_name?: string; visible?: boolean; fields?: { field_key: string; field_label: string; field_type: string; visible?: boolean }[] }[] } | null };
export async function loadDataSourceRegistry() {
  const auth = await supabase.rpc('is_manager');
  if (auth.error || auth.data !== true) throw new Error('Manager access required');
  const sources: RegistrySource[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.from('form_configurations').select('id,form_key,form_name,version,published_config').order('display_order').order('id').range(offset, offset + 99);
    if (error) throw error;
    for (const row of (data ?? []) as FormRow[]) {
      const fields = new Map<string, RegistryField>();
      for (const section of row.published_config?.sections ?? []) {
        for (const field of section.fields ?? []) {
          if (['instructions', 'divider'].includes(field.field_type)) continue;
          fields.set(field.field_key, { field_key: field.field_key, field_label: field.field_label, field_type: field.field_type, section: section.section_name ?? '', visible: section.visible !== false && field.visible !== false });
        }
      }
      sources.push({ id: row.id, key: row.form_key, label: row.published_config?.form_name ?? row.form_name, version: row.version, enabled: row.published_config?.enabled === true, fields: [...fields.values()] });
    }
    if (!data || data.length < 100) break;
  }
  return { sources, ...await loadWorkspaceBindings() };
}
