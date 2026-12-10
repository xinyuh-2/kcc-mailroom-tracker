export type BuiltInFormKey =
  | 'intake'
  | 'delivery'
  | 'security_guard'
  | 'external_pickup';

export type FormKey = string;

export type FieldType =
  | 'text'
  | 'number'
  | 'email'
  | 'phone'
  | 'dropdown'
  | 'textarea'
  | 'checkbox'
  | 'date'
  | 'signature'
  | 'photo'
  | 'barcode'
  | 'staff_selector'
  | 'package_selector'
  | 'decimal'
  | 'multi_select'
  | 'radio'
  | 'boolean'
  | 'time'
  | 'datetime'
  | 'timestamp'
  | 'file'
  | 'qr_code'
  | 'security_guard_selector'
  | 'instructions'
  | 'divider';

export type KeyboardType =
  | 'default'
  | 'numeric'
  | 'decimal'
  | 'email'
  | 'tel'
  | 'url';

export type ValidationType =
  | 'none'
  | 'digits_only'
  | 'alphanumeric'
  | 'email'
  | 'phone';

export interface FormDropdownOption {
  label: string;
  value: string;
  active: boolean;
  display_order: number;
}

export interface FormField {
  field_key: string;
  field_label: string;
  placeholder: string | null;
  help_text: string | null;

  field_type: FieldType;
  keyboard_type: KeyboardType;
  validation_type: ValidationType;

  required: boolean;
  visible: boolean;
  is_system: boolean;

  display_order: number;
  default_value: unknown;
  settings: Record<string, unknown>;

  options: FormDropdownOption[];
}

export interface FormSection {
  section_key: string;
  section_name: string;
  description: string | null;

  display_order: number;
  visible: boolean;
  is_system: boolean;

  fields: FormField[];
}

export interface FormConfiguration {
  form_key: FormKey;
  form_name: string;
  description: string | null;

  enabled: boolean;
  version: number;
  published_at: string;

  sections: FormSection[];
}

// Manager-side database types

export interface FormConfigurationRow {
  archived_at?: string | null;
  id: string;
  display_order: number;
  form_key: FormKey;
  form_name: string;
  description: string | null;
  enabled: boolean;
  version: number;
  published_config: FormConfiguration | null;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FormSectionRow {
  id: string;
  form_id: string;
  section_key: string;
  section_name: string;
  description: string | null;
  display_order: number;
  visible: boolean;
  is_system: boolean;
  created_at: string;
}

export interface FormFieldRow
  extends Omit<FormField, 'options'> {
  id: string;
  form_id: string;
  section_id: string;
  created_at: string;
}

export interface FormDropdownOptionRow {
  id: string;
  field_id: string;
  option_label: string;
  option_value: string;
  display_order: number;
  active: boolean;
  created_at: string;
}

export interface FormConfigurationHistoryRow {
  id: string;
  form_id: string;
  version: number;
  configuration_snapshot: FormConfiguration;
  changed_by: string | null;
  change_summary: string | null;
  created_at: string;
}

export interface PublishConfigurationResult {
  success: boolean;
  form_key: FormKey;
  version: number;
  published_at: string;
}
