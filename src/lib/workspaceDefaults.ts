
import type { WorkspaceConfig } from '@/types/workspaceConfig';

export const DEFAULT_WORKSPACE_CONFIG: WorkspaceConfig = {
  title: 'Mailroom Tracker',
  subtitle: '',
  announcement: '',
  announcement_enabled: false,
  show_pending_count: true,
  show_package_count: true,
  default_view: 'intake',

  modules: [
    {
      key: 'intake',
      label: 'Intake',
      visible: true,
      display_order: 10,
      theme: 'blue',
    },
    {
      key: 'security',
      label: 'Security',
      visible: true,
      display_order: 20,
      theme: 'rose',
    },
    {
      key: 'delivery',
      label: 'Delivery',
      visible: true,
      display_order: 30,
      theme: 'green',
    },
    {
      key: 'external-pickup',
      label: 'External Pickup',
      visible: true,
      display_order: 40,
      theme: 'indigo',
    },
    {
      key: 'log',
      label: 'Log',
      visible: true,
      display_order: 50,
      theme: 'slate',
    },
  ],
};
