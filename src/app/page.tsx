'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DirectoryEntry, PackageItem } from '@/types/mailroom';
import { fetchDirectory } from '@/lib/directory';
import IntakeTab from '@/components/IntakeTab';
import SecurityGuardTab from '@/components/SecurityGuardTab';
import DeliveryTab from '@/components/DeliveryTab';
import ExternalPickupTab from '@/components/ExternalPickupTab';
import PackageLogTable from '@/components/PackageLogTable';
import WorkflowForm from '@/components/forms/WorkflowForm';

import FormNavigation from '@/components/FormNavigation';
import { usePublishedForms } from '@/hooks/usePublishedForms';

export default function PackageTrackerApp() {
  const [activeView, setActiveView] = useState<string>('intake');
  const [previewDynamicForm, setPreviewDynamicForm] =
  useState(false);

const isDevelopment =
  process.env.NODE_ENV === 'development';
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);

  async function refreshAll() {
    const [{ data: pkgData }, { data: delData }, dirData] = await Promise.all([
      supabase.from('packages').select('*').is('deleted_at', null).order('received_at', { ascending: false }),
      supabase.from('deliveries').select('id, signature_url, photo_url, photo_urls'),
      fetchDirectory(),
    ]);

    const deliveryById = new Map<
      string,
      {
        signature_url: string | null;
        photo_url: string | null;
        photo_urls: string[];
      }
    >();

    for (const del of delData || []) {
      if (del.id) {
        const delUrls =
          Array.isArray(del.photo_urls) && del.photo_urls.length > 0
            ? del.photo_urls
            : del.photo_url
            ? [del.photo_url]
            : [];

        deliveryById.set(del.id, {
          signature_url: del.signature_url ?? null,
          photo_url: delUrls[0] ?? del.photo_url ?? null,
          photo_urls: delUrls,
        });
      }
    }

    const loadedPackages: PackageItem[] = (pkgData || []).map((pkg: any) => {
      const linkedDelivery = pkg.delivery_id ? deliveryById.get(pkg.delivery_id) : undefined;

      const intakeUrls =
        Array.isArray(pkg.photo_urls) && pkg.photo_urls.length > 0
          ? pkg.photo_urls
          : pkg.photo_url
          ? [pkg.photo_url]
          : [];

      const deliveryUrls =
        Array.isArray(pkg.delivery_photo_urls) && pkg.delivery_photo_urls.length > 0
          ? pkg.delivery_photo_urls
          : linkedDelivery?.photo_urls?.length
          ? linkedDelivery.photo_urls
          : pkg.delivery_photo_url
          ? [pkg.delivery_photo_url]
          : linkedDelivery?.photo_url
          ? [linkedDelivery.photo_url]
          : [];

      return {
        ...pkg,
        photo_url: intakeUrls[0] ?? pkg.photo_url ?? null,
        photo_urls: intakeUrls,
        signature_url: pkg.signature_url || linkedDelivery?.signature_url || null,
        delivery_photo_url: deliveryUrls[0] ?? linkedDelivery?.photo_url ?? null,
        delivery_photo_urls: deliveryUrls,
      };
    });

    setPackages(loadedPackages);

    const byEmail = new Map<string, DirectoryEntry>();
    for (const entry of dirData) {
      byEmail.set(entry.email.toLowerCase(), entry);
    }
    for (const pkg of loadedPackages) {
      const email = pkg.recipient_email?.trim().toLowerCase();
      if (email && !byEmail.has(email) && pkg.recipient_name) {
        byEmail.set(email, {
          id: pkg.id,
          name: pkg.recipient_name,
          email,
          building: pkg.building,
          room_number: pkg.room_number,
          position: pkg.recipient_position,
        });
      }
    }

    setDirectory(Array.from(byEmail.values()));
  }

  useEffect(() => {
    refreshAll();
  }, []);

  const { forms, loading, error, refresh } = usePublishedForms();
  const order = ['intake', 'security_guard', 'delivery', 'external_pickup'];
  const navigationForms = [...forms].sort((a, b) => {
    const rank = (key: string) => order.includes(key) ? order.indexOf(key) : order.length;
    return rank(a.form_key) - rank(b.form_key);
  });
  const available = forms.some((form) => form.form_key === activeView);
  const view = activeView === 'log' || available
    ? activeView
    : navigationForms[0]?.form_key ?? 'log';

  const pendingCount = packages.filter((p) => p.status === 'Pending').length;

  return (
    <div className="min-h-screen bg-slate-100 text-gray-900 pb-24">
      {/* Top AppSheet-style Header */}
      <header className="sticky top-0 z-20 bg-white border-b-2 border-slate-200 px-4 py-3.5 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-blue-950 leading-tight">
              Mailroom Tracker
            </h1>
            <p className="text-sm font-bold text-slate-600">
              {pendingCount} pending on shelf
            </p>
          </div>

          <FormNavigation forms={navigationForms} activeView={view}
            onChange={setActiveView} packageCount={packages.length} />
        </div>
      </header>

      <main className={`${view === 'log' ? 'max-w-7xl' : 'max-w-3xl'} mx-auto px-3 sm:px-4 pt-4`}>
        {error && (
          <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">
            Unable to load forms: {error}
            <button type="button" className="ml-3 underline" onClick={() => void refresh()}>Retry</button>
          </div>
        )}
        {loading && forms.length === 0 && !error && <p>Loading forms...</p>}

{view === 'intake' && (
  <div className="space-y-4">
    {isDevelopment && (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white p-3">
        <div>
          <p className="text-sm font-semibold">
            Form Engine
          </p>

          <p className="text-xs text-slate-500">
            {previewDynamicForm
              ? 'Universal form preview'
              : 'Original intake interface'}
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            setPreviewDynamicForm(previous => !previous)
          }
          className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white"
        >
          {previewDynamicForm
            ? 'Use Original'
            : 'Preview New Form'}
        </button>
      </div>
    )}

    {isDevelopment && previewDynamicForm ? (
      <WorkflowForm
        formKey="intake"
        directory={directory}
        onSaved={refreshAll}
      />
    ) : (
      <IntakeTab
        directory={directory}
        onSaved={refreshAll}
      />
    )}
  </div>
)}

        {view === 'security_guard' && <SecurityGuardTab directory={directory} onSaved={refreshAll} />}
        {view === 'delivery' && <DeliveryTab packages={packages} directory={directory} onSaved={refreshAll} />}
        {view === 'external_pickup' && <ExternalPickupTab onSaved={refreshAll} />}
        {view === 'log' && (!loading || forms.length > 0 || activeView === 'log') && <PackageLogTable packages={packages} />}
        {view !== 'log' && !order.includes(view) && (
          <p className="rounded-lg bg-amber-50 p-4">This form is published, but its submission workflow is not supported yet.</p>
        )}
      </main>
      <FormNavigation forms={navigationForms} activeView={view}
        onChange={setActiveView} packageCount={packages.length} mobile />
    </div>
  );
}
