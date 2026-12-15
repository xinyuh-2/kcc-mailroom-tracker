'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// Existing shared components
import WorkflowForm from '@/components/forms/WorkflowForm';
import SecurityGuardManager from '@/components/SecurityGuardManager';
import StaffManager from '@/components/StaffManager';

// Admin components
import NativeWorkspaceTab from '@/components/workspace/NativeWorkspaceTab';
import CustomRecords from '@/components/records/CustomRecords';
import AdminLogin from './components/AdminLogin';
import AdminHeader from './components/AdminHeader';
import DataSourceRegistry from '@/components/records/DataSourceRegistry';
import RecordsTab from './components/RecordsTab';
import PackageTable from './components/PackageTable';
import BulkActions from './components/BulkActions';
import EditPackageModal from './components/EditPackageModal';
import MediaModal from './components/MediaModal';

// Unattended mail components
import UnattendedMailTab from './components/UnattendedMailTab';
import UnattendedReviewModal from './components/UnattendedReviewModal';

// Admin hook and types
import { useAdminPackages } from './hooks/useAdminPackages';
import type { AdminView } from './types';

import DataRetentionTab from './components/DataRetentionTab';
import FormConfigurationTab from './components/FormConfigurationTab';
import ExternalPickupRecords from './components/ExternalPickupRecords';

export default function AdminDashboardPage() {

const [unlocked, setUnlocked] = useState(false);
const [checkingSession, setCheckingSession] = useState(true);
const [managerEmail, setManagerEmail] = useState('');
const [signingOut, setSigningOut] = useState(false);

  const [activeView, setActiveView] =
    useState<AdminView>('records');

  const [externalPickupView, setExternalPickupView] =
  useState<'form' | 'records'>('form');

  const admin = useAdminPackages(unlocked);

useEffect(() => {
  let mounted = true;
  let requestId = 0;

  async function verifyManagerSession() {
    const currentRequest = ++requestId;

    try {
      const { data, error } =
        await supabase.auth.getUser();

      if (error || !data.user) {
        if (mounted && currentRequest === requestId) {
          setUnlocked(false);
          setManagerEmail('');
        }
        return;
      }

      const { data: roleData, error: roleError } =
        await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', data.user.id)
          .maybeSingle();

      if (!mounted || currentRequest !== requestId) {
        return;
      }

      if (roleError || roleData?.role !== 'manager') {
        setUnlocked(false);
        setManagerEmail('');
        return;
      }

      setManagerEmail(data.user.email || '');
      setUnlocked(true);

    } catch {
      if (mounted && currentRequest === requestId) {
        setUnlocked(false);
        setManagerEmail('');
      }
    } finally {
      if (mounted && currentRequest === requestId) {
        setCheckingSession(false);
      }
    }
  }

  void verifyManagerSession();

  const { data: { subscription } } =
    supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === 'SIGNED_OUT' || !session) {
        requestId++;
        setUnlocked(false);
        setManagerEmail('');
        setCheckingSession(false);
      } else {
        setTimeout(() => {
          if (mounted) {
            void verifyManagerSession();
          }
        }, 0);
      }
    });

  function handleFocus() {
    void verifyManagerSession();
  }

  window.addEventListener('focus', handleFocus);

  return () => {
    mounted = false;
    subscription.unsubscribe();
    window.removeEventListener('focus', handleFocus);
  };
}, []);

async function handleSignOut() {
  setSigningOut(true);

  try {
    const { error } = await supabase.auth.signOut({
      scope: 'local',
    });

    if (error) throw error;

    setUnlocked(false);
    setManagerEmail('');
    setActiveView('records');

    // Clear the previous manager's in-memory dashboard data.
    window.location.reload();

  } catch (error) {
    alert(
      'Unable to sign out: ' +
        (error instanceof Error
          ? error.message
          : String(error))
    );
  } finally {
    setSigningOut(false);
  }
}

  // ==========================================
  // MANAGER LOGIN
  // ==========================================

  
  if (checkingSession) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center">
        <p className="text-gray-600 font-bold">Verifying manager session...</p>
      </main>
    );
  }

  if (!unlocked) {
    return <AdminLogin onUnlock={() => window.location.reload()} />;
  }

  // ==========================================
  // MANAGER DASHBOARD
  // ==========================================

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <header className="flex min-h-[64px] flex-wrap items-center justify-between gap-3 bg-[#172f49] px-4 py-3 text-white sm:px-6">
        <div className="flex items-center gap-3"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 rounded-lg bg-white/10 p-1 text-sky-200" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5"/></svg><div><h1 className="text-lg font-semibold">KCC Mailroom</h1><p className="text-xs text-slate-200">Manager Console</p></div></div>
        <div className="flex flex-wrap items-center gap-3"><span className="max-w-[240px] break-all text-xs text-slate-200">{managerEmail}</span><button type="button" onClick={()=>void handleSignOut()} disabled={signingOut} className="rounded-md border border-white/30 px-3 py-2 text-xs font-semibold hover:bg-white/10 disabled:opacity-50">{signingOut?'Signing out…':'Sign out'}</button></div>
      </header>
      <div className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-[224px_minmax(0,1fr)]">
        <AdminHeader activeView={activeView} setActiveView={setActiveView} packages={admin.packages} filteredPackages={admin.filteredPackages}/>
        <div className="min-w-0 space-y-5 bg-[#f5f7fb] p-3 sm:p-5 lg:p-6">

        {activeView === 'data-connections' && <><h2 className="text-2xl font-semibold">Data Connections</h2><DataSourceRegistry /></>}

        {activeView.startsWith('page_') && <NativeWorkspaceTab key={activeView} pageKey={activeView} directory={admin.directory} onSaved={admin.loadAllData} />}

        {activeView === 'custom-records' && <CustomRecords />}

        {activeView === 'data-retention' && <DataRetentionTab />}

        {/* Package Intake Tab */}
        {activeView === 'intake' && (
          <WorkflowForm engine={process.env.NEXT_PUBLIC_UNIVERSAL_MANAGER_TEST === 'true' ? 'universal' : 'legacy'} key="intake" formKey="intake" directory={admin.directory} onSaved={admin.loadAllData} />
        )}

        {activeView === 'form-config' && (
  <FormConfigurationTab />
)}

        {/* Package Delivery Tab */}
        {activeView === 'delivery' && (
          <WorkflowForm engine={process.env.NEXT_PUBLIC_UNIVERSAL_MANAGER_TEST === 'true' ? 'universal' : 'legacy'} key="delivery" formKey="delivery" directory={admin.directory} onSaved={admin.loadAllData} />
        )}
{/* External Package Pickup Tab */}
{activeView === 'external-pickup' && (
  <div className="space-y-4">

    <div className="flex flex-wrap gap-2 rounded-xl border bg-white p-4">

      <button
        type="button"
        onClick={() => setExternalPickupView('form')}
        className={`rounded-lg px-4 py-2 font-bold text-sm ${
          externalPickupView === 'form'
            ? 'bg-blue-700 text-white'
            : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
        }`}
      >
        + New Pickup
      </button>

      <button
        type="button"
        onClick={() => setExternalPickupView('records')}
        className={`rounded-lg px-4 py-2 font-bold text-sm ${
          externalPickupView === 'records'
            ? 'bg-blue-700 text-white'
            : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
        }`}
      >
        Pickup Records
      </button>

    </div>

    {externalPickupView === 'form' && (
      <WorkflowForm engine={process.env.NEXT_PUBLIC_UNIVERSAL_MANAGER_TEST === 'true' ? 'universal' : 'legacy'} key="external_pickup" formKey="external_pickup" directory={admin.directory} onSaved={admin.loadAllData} />
    )}

    {externalPickupView === 'records' && (
      <ExternalPickupRecords />
    )}

  </div>
)}
        
        {/* Mailroom Staff Management Tab */}
        {activeView === 'staff' && (
          <StaffManager />
        )}

        {/* Security Guard Management Tab */}
        {activeView === 'guards' && (
          <SecurityGuardManager />
        )}

        {/* Security Guard Intake Tab */}
        {activeView === 'guard-intake' && (
          <WorkflowForm engine={process.env.NEXT_PUBLIC_UNIVERSAL_MANAGER_TEST === 'true' ? 'universal' : 'legacy'} key="security_guard" formKey="security_guard" directory={admin.directory} onSaved={admin.loadAllData} />
        )}

        {/* Unattended Mail Review Tab */}
        {activeView === 'unattended' && (
          <UnattendedMailTab
            packages={admin.packages}
            loading={admin.loading}
            onReview={admin.setReviewingPkg}
            onViewMedia={admin.openPackageMedia}
          />
        )}

        {/* All Package Records */}
        {activeView === 'records' && (

          <RecordsTab
  packages={admin.packages}
  calendarPackages={admin.calendarPackages}
  filteredPackages={admin.filteredPackages}

  search={admin.search}
  setSearch={admin.setSearch}

  statusFilter={admin.statusFilter}
  setStatusFilter={admin.setStatusFilter}

  dateField={admin.dateField}
  setDateField={admin.setDateField}

  selectedDate={admin.selectedDate}
  setSelectedDate={admin.setSelectedDate}

  selectedMonth={admin.selectedMonth}
  setSelectedMonth={admin.setSelectedMonth}

  startDate={admin.startDate}
  setStartDate={admin.setStartDate}

  endDate={admin.endDate}
  setEndDate={admin.setEndDate}

  sortOrder={admin.sortOrder}
  setSortOrder={admin.setSortOrder}

  clearDateFilters={admin.clearDateFilters}
>

            {(filters, csvActions) => <PackageTable
              filters={filters}
              csvActions={csvActions}
              bulkActions={<BulkActions
              selectedIds={admin.selectedIds}
              selectedPackages={admin.selectedPackages}
              updatingBulkStatus={admin.updatingBulkStatus}
              deletingBulk={admin.deletingBulk}
              handleBulkStatusUpdate={admin.handleBulkStatusUpdate}
              handleBulkDelete={admin.handleBulkDelete}
            />}
              directory={admin.directory}
              openIntake={()=>setActiveView('intake')}
              customFilter={{search:admin.search,status:admin.statusFilter,dateField:admin.dateField,selectedDate:admin.selectedDate,selectedMonth:admin.selectedMonth,startDate:admin.startDate,endDate:admin.endDate,sortOrder:admin.sortOrder}}
              loading={admin.loading}
              filteredPackages={admin.filteredPackages}
              allPackages={admin.packages}
              selectedIds={admin.selectedIds}
              allFilteredSelected={admin.allFilteredSelected}
              updatingRowId={admin.updatingRowId}
              toggleRowSelection={admin.toggleRowSelection}
              toggleSelectAllFiltered={admin.toggleSelectAllFiltered}
              handleQuickStatusChange={admin.handleQuickStatusChange}
              openPackageMedia={admin.openPackageMedia}
              setEditingPkg={admin.setEditingPkg}
              setReviewingPkg={admin.setReviewingPkg}
              handleDeletePackage={admin.handleDeletePackage}
            />}
          </RecordsTab>
        )}

        {/* Edit Package Modal */}
        <EditPackageModal
          editingPkg={admin.editingPkg}
          setEditingPkg={admin.setEditingPkg}
          savingEdit={admin.savingEdit}
          handleSaveEdit={admin.handleSaveEdit}
        />

        {/* Unattended Mail Review Modal */}
        <UnattendedReviewModal
          editingPkg={admin.reviewingPkg}
          setEditingPkg={admin.setReviewingPkg}
          saving={admin.savingReview}
          onSave={admin.handleSaveReview}
        />

        {/* Package Media Modal */}
        <MediaModal
          mediaModal={admin.mediaModal}
          setMediaModal={admin.setMediaModal}
        />

        </div>
      </div>

    </main>
  );
}
