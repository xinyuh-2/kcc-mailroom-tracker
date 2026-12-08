
'use client';

import type {
  WorkspaceConfig,
  WorkspaceModuleKey,
  WorkspaceTheme,
} from '@/types/workspaceConfig';

interface WorkspaceNavigationProps {
  configuration: WorkspaceConfig;
  activeView: WorkspaceModuleKey;
  setActiveView: (view: WorkspaceModuleKey) => void;
  packageCount: number;
  variant: 'desktop' | 'mobile';
}

const desktopThemes: Record<WorkspaceTheme, string> = {
  blue: 'bg-blue-700 text-white',
  rose: 'bg-rose-700 text-white',
  green: 'bg-green-700 text-white',
  indigo: 'bg-indigo-700 text-white',
  slate: 'bg-slate-900 text-white',
};

const mobileThemes: Record<WorkspaceTheme, string> = {
  blue: 'bg-blue-50 text-blue-800 border-t-4 border-t-blue-700',
  rose: 'bg-rose-50 text-rose-800 border-t-4 border-t-rose-700',
  green: 'bg-green-50 text-green-800 border-t-4 border-t-green-700',
  indigo: 'bg-indigo-50 text-indigo-800 border-t-4 border-t-indigo-700',
  slate: 'bg-slate-100 text-slate-950 border-t-4 border-t-slate-900',
};

export default function WorkspaceNavigation({
  configuration,
  activeView,
  setActiveView,
  packageCount,
  variant,
}: WorkspaceNavigationProps) {
  const modules = [...configuration.modules]
    .filter(module => module.visible)
    .sort((a, b) => a.display_order - b.display_order);

  const isMobile = variant === 'mobile';

  if (modules.length === 0) return null;

  return (
    <nav
      aria-label={isMobile ? 'Mobile navigation' : 'Desktop navigation'}
      className={
        isMobile
          ? 'lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t-2 border-slate-300 grid shadow-lg'
          : 'hidden lg:flex flex-wrap justify-end gap-2'
      }
      style={
        isMobile
          ? {
              gridTemplateColumns: `repeat(${modules.length}, minmax(0, 1fr))`,
            }
          : undefined
      }
    >
      {modules.map(module => {
        const selected = activeView === module.key;

        const label =
          module.key === 'log' && configuration.show_package_count
            ? `${module.label} (${packageCount})`
            : module.label;

        return (
          <button
            key={module.key}
            type="button"
            aria-current={selected ? 'page' : undefined}
            onClick={() => {
              setActiveView(module.key);

              if (isMobile) {
                window.scrollTo({
                  top: 0,
                  behavior: 'smooth',
                });
              }
            }}
            className={
              isMobile
                ? `min-w-0 break-words px-1 py-3.5 text-center text-xs sm:text-sm font-extrabold border-r border-slate-200 ${
                    selected
                      ? mobileThemes[module.theme]
                      : 'text-slate-700'
                  }`
                : `px-4 py-2 rounded-lg text-base font-extrabold transition-colors ${
                    selected
                      ? desktopThemes[module.theme]
                      : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                  }`
            }
          >
            {label}
          </button>
        );
      })}

      {!isMobile && (
        <a
          href="/admin"
          className="px-4 py-2 rounded-lg font-bold text-sm bg-gray-900 text-white hover:bg-black"
        >
          Manager Admin
        </a>
      )}
    </nav>
  );
}
