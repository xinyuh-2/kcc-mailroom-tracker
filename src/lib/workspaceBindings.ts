import { supabase } from '@/lib/supabase';
export interface DataField { field_key: string; reference_name: string; label: string; value_kind: string }
export interface FieldBinding { form_id: string; source_field_key: string; target_field_key: string }
export async function loadWorkspaceBindings() {
 const [dictionary, bindings] = await Promise.all([
  supabase.from('workspace_data_fields').select('*').order('reference_name'),
  supabase.from('workspace_field_bindings').select('*')
 ]);
 if(dictionary.error) throw dictionary.error;
 if(bindings.error) throw bindings.error;
 return {dictionary: (dictionary.data ?? []) as DataField[], bindings: (bindings.data ?? []) as FieldBinding[]};
}
export function projectRecord(formId: string, values: Record<string, unknown>, bindings: FieldBinding[]) {
 const result: Record<string, unknown> = Object.create(null);
 for(const b of bindings) if(b.form_id === formId && Object.prototype.hasOwnProperty.call(values,b.source_field_key)) result[b.target_field_key] = values[b.source_field_key];
 return result;
}
