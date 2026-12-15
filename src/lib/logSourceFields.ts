import type { RegistrySource } from './dataSourceRegistry';
import type { DataField } from './workspaceBindings';
export function sourceTarget(formId: string, fieldKey: string) { return `source:${formId}:${fieldKey}`; }
export function readSourceTarget(target: string) {
  const match = /^source:([^:]+):(.+)$/.exec(target);
  return match ? { formId: match[1], fieldKey: match[2] } : null;
}
export function logSourceFields(sources: RegistrySource[]): DataField[] {
  return sources.filter(s => s.key.startsWith('custom_')).flatMap(s => s.fields.map(f => ({
    field_key: sourceTarget(s.id, f.field_key), reference_name: s.label,
    label: f.field_label, value_kind: ['photo','signature','file'].includes(f.field_type) ? 'media' : f.field_type,
  })));
}
export function sourceValue(target: string, row: {form_id:string;field_values:Record<string,unknown>}) {
  const ref = readSourceTarget(target);
  return ref && ref.formId === row.form_id && Object.prototype.hasOwnProperty.call(row.field_values,ref.fieldKey) ? row.field_values[ref.fieldKey] : null;
}
