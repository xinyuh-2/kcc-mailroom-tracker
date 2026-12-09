export type WorkflowType =
  | 'package_intake'
  | 'package_delivery'
  | 'external_pickup'
  | 'security_guard'
  | 'custom';

export interface WorkflowSubmission {
  p_configuration_version: number;
  p_submission_id: string;
  p_custom_values: Record<string, unknown>;
  p_system_values?: Record<string, unknown>;
}

export interface WorkflowContext {
  formKey: string;
  submission: WorkflowSubmission;
}

export interface WorkflowDefinition {
  type: WorkflowType;
  label: string;
  description: string;
  ready: boolean;
}