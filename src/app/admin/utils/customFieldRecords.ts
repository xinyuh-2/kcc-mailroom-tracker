import { supabase } from '@/lib/supabase';
import type { AdminPackageRow } from '../types';

export type CustomRecord = {
  id: string; form_key: string; section_name: string; field_label: string;
  field_type: string; field_value: unknown;
};
export type CustomDisplay = CustomRecord & { text: string; media: { name: string; url: string }[] };

export async function loadCustomRecords(pkg: AdminPackageRow): Promise<CustomRecord[]> {
  const filters = [`package_id.eq.${pkg.id}`];
  if (pkg.delivery_id) filters.push(`delivery_id.eq.${pkg.delivery_id}`);
  if (pkg.external_pickup_id) filters.push(`external_pickup_id.eq.${pkg.external_pickup_id}`);
  const result: CustomRecord[] = [];
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await supabase.from('custom_field_values')
      .select('id,form_key,section_name,field_label,field_type,field_value')
      .or(filters.join(',')).order('created_at').order('id').range(offset, offset + 199);
    if (error) throw new Error('Custom fields: ' + error.message);
    result.push(...(data ?? []) as CustomRecord[]);
    if (!data || data.length < 200) return result;
  }
}
function displayValue(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(displayValue).join(', ') || '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
export async function customDisplay(pkg: AdminPackageRow, embed = false): Promise<CustomDisplay[]> {
  const records = await loadCustomRecords(pkg);
  const result: CustomDisplay[] = [];
  for (const record of records) {
    const media: CustomDisplay['media'] = [];
    const isMedia = ['photo','signature','file'].includes(record.field_type);
    if (isMedia && record.field_value != null) {
      if (!Array.isArray(record.field_value)) throw new Error('Invalid custom media value: ' + record.field_label);
      for (const path of record.field_value) {
        if (typeof path !== 'string' || !path || path.includes('://')) throw new Error('Invalid custom media path');
        const name = path.split('/').pop() || 'Attachment';
        if (embed && record.field_type === 'file') { media.push({name,url:''}); continue; }
        if (embed) {
          const {data,error} = await supabase.storage.from('custom-form-media').download(path);
          if (error || !data) throw new Error('Unable to download ' + record.field_label);
          if (!['image/png','image/jpeg','image/webp'].includes(data.type)) throw new Error('Unsupported custom image format');
          const url = await new Promise<string>((resolve,reject) => {
            const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(data);
          });
          media.push({name,url});
        } else {
          const {data,error} = await supabase.storage.from('custom-form-media').createSignedUrl(path, 600);
          if (error || !data?.signedUrl) throw new Error('Unable to open ' + record.field_label);
          media.push({name,url:data.signedUrl});
        }
      }
    }
    result.push({...record, text: isMedia ? (media.length ? '' : '—') : displayValue(record.field_value), media});
  }
  return result;
}
