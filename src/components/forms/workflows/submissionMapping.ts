import type { FormConfiguration, FieldType } from '../../../types/formConfig';
import type { WorkflowSubmission } from './types';

const text: FieldType[] = ['text','textarea','barcode','qr_code','email','phone','dropdown','radio'];
const mappings: Record<string, Record<string, FieldType[]>> = {
  intake: {tracking_number:text, recipient_name:text, recipient_email:text, carrier:text, carrier_type:text, building:text, room_number:text, received_by:['staff_selector'], notes:text, intake_photos:['photo']},
  delivery: {package_ids:['package_selector'], picked_up_by:text, recipient_position:text, delivered_by:['staff_selector'], delivery_notes:text, signature:['signature'], delivery_photos:['photo']},
  external_pickup: {package_ids:['package_selector'], addressee_name:text, department:text, building:text, room_number:text, email:text, signature:['signature']},
  security_guard: {received_by:['security_guard_selector','dropdown'], found_building:text, found_location:text, stored_location:text, notes:text, intake_photos:['photo']},
};

/** Pure planning function. No database calls. Do not send this plan to legacy RPCs. */
export function planSubmission(config: FormConfiguration, submission: WorkflowSubmission) {
  if (!config.enabled || config.version !== submission.p_configuration_version) throw new Error('Configuration changed or disabled.');
  const fields = new Map(config.sections.filter(s => s.visible).flatMap(s => s.fields.filter(f => f.visible && !['instructions','divider','timestamp'].includes(f.field_type)).map(f => [f.field_key,f] as const)));
  const all = Object.create(null) as Record<string,unknown>;
  const business = Object.create(null) as Record<string,unknown>;
  const unmapped: string[] = [];
  for (const [system, values] of [[true,submission.p_system_values ?? {}],[false,submission.p_custom_values]] as const) {
    for (const [key,value] of Object.entries(values)) {
      const field = fields.get(key);
      if (!field || field.is_system !== system || Object.hasOwn(all,key)) throw new Error(`Unexpected field: ${key}`);
      all[key] = value;
      if (!system) continue;
      const accepted = Object.hasOwn(mappings,config.form_key) ? mappings[config.form_key] : {};
      if (Object.hasOwn(accepted,key) && accepted[key].includes(field.field_type)) business[key] = value;
      else unmapped.push(key);
    }
  }
  for (const [key,field] of fields) {
    const v = all[key];
    if (field.required && (v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length))) throw new Error(`${field.field_label} is required.`);
  }
  return {formKey:config.form_key, version:config.version, submissionId:submission.p_submission_id, allValues:all, businessValues:business, unmappedSystemKeys:unmapped};
}
