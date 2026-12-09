import type {
  WorkflowType,
  WorkflowDefinition,
} from './types';

export const WORKFLOW_REGISTRY: Record<
  WorkflowType,
  WorkflowDefinition
> = {
  package_intake: {
    type: 'package_intake',
    label: 'Package Intake',
    description: 'Create an incoming package record.',
    ready: false,
  },

  package_delivery: {
    type: 'package_delivery',
    label: 'Package Delivery',
    description: 'Release packages and record delivery.',
    ready: false,
  },

  external_pickup: {
    type: 'external_pickup',
    label: 'External Package Pickup',
    description: 'Record an external package pickup.',
    ready: false,
  },

  security_guard: {
    type: 'security_guard',
    label: 'Security Guard Intake',
    description: 'Report unattended packages and mail.',
    ready: false,
  },

  custom: {
    type: 'custom',
    label: 'Custom Submission',
    description: 'Save a general-purpose form submission.',
    ready: false,
  },
};

const BUILT_IN_WORKFLOWS: Record<string, WorkflowType> = {
  intake: 'package_intake',
  delivery: 'package_delivery',
  external_pickup: 'external_pickup',
  security_guard: 'security_guard',
};

export function resolveWorkflow(
  formKey: string
): WorkflowType {
  return Object.prototype.hasOwnProperty.call(
    BUILT_IN_WORKFLOWS,
    formKey
  )
    ? BUILT_IN_WORKFLOWS[formKey]
    : 'custom';
}

export function getWorkflow(
  formKey: string
): WorkflowDefinition {
  return WORKFLOW_REGISTRY[resolveWorkflow(formKey)];
}

export function listWorkflows(): WorkflowDefinition[] {
  return Object.values(WORKFLOW_REGISTRY);
}