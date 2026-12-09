'use client';

import type { PublishedForm } from '@/hooks/usePublishedForms';

interface FormNavigationProps {
  forms: PublishedForm[];
  activeView: string;
  onChange: (view: string) => void;
  packageCount: number;
  mobile?: boolean;
}

export default function FormNavigation({
  forms,
  activeView,
  onChange,
  packageCount,
  mobile = false,
}: FormNavigationProps) {
  const items = [
    ...forms.map((form) => ({
      key: form.form_key,
      label: form.form_name,
    })),
    {
      key: 'log',
      label: `Log (${packageCount})`,
    },
  ];

  return (
    <nav
      aria-label="App views"
      className={
        mobile
          ? 'lg:hidden fixed bottom-0 inset-x-0 z-30 flex overflow-x-auto bg-white border-t-2 border-slate-300 shadow-lg'
          : 'hidden lg:flex flex-wrap justify-end gap-2'
      }
    >
      {items.map((item) => {
        const active = activeView === item.key;

        return (
          <button
            key={item.key}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              onChange(item.key);

              if (mobile) {
                window.scrollTo({
                  top: 0,
                  behavior: 'smooth',
                });
              }
            }}
            className={`font-bold transition-colors ${
              mobile
                ? 'flex-1 min-w-[100px] px-3 py-3.5 text-xs border-r border-slate-200'
                : 'px-4 py-2 rounded-lg text-sm'
            } ${
              active
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
          >
            {item.label}
          </button>
        );
      })}

      {!mobile && (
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