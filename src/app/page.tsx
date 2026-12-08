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
import WorkspaceNavigation from '@/components/WorkspaceNavigation';
import { DEFAULT_WORKSPACE_CONFIG } from '@/lib/workspaceDefaults';
import type { WorkspaceModuleKey } from '@/types/workspaceConfig';

type AppView = WorkspaceModuleKey;

export default function PackageTrackerApp() {
  const configuration = DEFAULT_WORKSPACE_CONFIG;

const [activeView, setActiveView] = useState<AppView>(
  configuration.default_view
);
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

  const pendingCount = packages.filter((p) => p.status === 'Pending').length;

  return (
    <div className="min-h-screen bg-slate-100 text-gray-900 pb-24">

      {/* Employee Portal Header */}
      <header className="sticky top-0 z-20 bg-white border-b-2 border-slate-200 px-4 py-3.5 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">

          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-blue-950 leading-tight break-words">
              {configuration.title}
            </h1>

            {configuration.subtitle && (
              <p className="text-sm text-slate-600 break-words">
                {configuration.subtitle}
              </p>
            )}

            {configuration.show_pending_count && (
              <p className="text-sm font-bold text-slate-600">
                {pendingCount} pending on shelf
              </p>
            )}
          </div>

          {/* Desktop Navigation */}
          <WorkspaceNavigation
            configuration={configuration}
            activeView={activeView}
            setActiveView={setActiveView}
            packageCount={packages.length}
            variant="desktop"
          />

        </div>
      </header>

      {/* Workspace Announcement */}
      {configuration.announcement_enabled &&
        configuration.announcement.trim() && (
          <div className="max-w-7xl mx-auto px-2 sm:px-4 pt-4">
            <div
              role="status"
              className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-950"
            >
              <p className="text-sm font-bold mb-1">
                Announcement
              </p>

              <p className="text-sm whitespace-pre-wrap break-words">
                {configuration.announcement}
              </p>
            </div>
          </div>
        )}

      {/* Main Workspace */}
      <main
        className={`${
          activeView === 'log'
            ? 'max-w-7xl'
            : 'max-w-3xl'
        } w-full min-w-0 mx-auto px-2 sm:px-4 pt-2 sm:pt-4`}
      >

        {activeView === 'intake' && (
          <IntakeTab
            directory={directory}
            onSaved={refreshAll}
          />
        )}

        {activeView === 'security' && (
          <SecurityGuardTab
            directory={directory}
            onSaved={refreshAll}
          />
        )}

        {activeView === 'delivery' && (
          <DeliveryTab
            packages={packages}
            directory={directory}
            onSaved={refreshAll}
          />
        )}

        {activeView === 'external-pickup' && (
          <ExternalPickupTab
            onSaved={refreshAll}
          />
        )}

        {activeView === 'log' && (
          <PackageLogTable
            packages={packages}
          />
        )}

      </main>

      {/* Mobile Navigation */}
      <WorkspaceNavigation
        configuration={configuration}
        activeView={activeView}
        setActiveView={setActiveView}
        packageCount={packages.length}
        variant="mobile"
      />

    </div>
  );
}
