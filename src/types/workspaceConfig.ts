
export type WorkspaceModuleKey =
  | 'intake'
  | 'security'
  | 'delivery'
  | 'external-pickup'
  | 'log';

export type WorkspaceTheme =
  | 'blue'
  | 'green'
  | 'indigo'
  | 'rose'
  | 'slate';

export interface WorkspaceModule {
  key: WorkspaceModuleKey;
  label: string;
  visible: boolean;
  display_order: number;
  theme: WorkspaceTheme;
}

export interface WorkspaceConfig {
  title: string;
  subtitle: string;
  announcement: string;
  announcement_enabled: boolean;
  show_pending_count: boolean;
  show_package_count: boolean;
  default_view: WorkspaceModuleKey;
  modules: WorkspaceModule[];
}

export interface PublishedWorkspaceConfig {
  version: number;
  published_at: string;
  configuration: WorkspaceConfig;
}
