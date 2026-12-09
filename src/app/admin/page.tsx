'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// Existing shared components
import IntakeTab from '@/components/IntakeTab';
import WorkflowForm from '@/components/forms/WorkflowForm';
import DeliveryTab from '@/components/DeliveryTab';
import SecurityGuardManager from '@/components/SecurityGuardManager';
import SecurityGuardTab from '@/components/SecurityGuardTab';
import StaffManager from '@/components/StaffManager';

// Admin components
import AdminLogin from './components/AdminLogin';
import AdminHeader from './components/AdminHeader';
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
import ExternalPickupTab from '@/components/ExternalPickupTab';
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
  const isDevelopment = process.env.NODE_ENV === 'development';
  const [previewDynamicForm, setPreviewDynamicForm] = useState(true);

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
    <main className="min-h-screen bg-slate-100 p-4 sm:p-8">

      <div className="max-w-7xl mx-auto space-y-6">


{/* Manager Account Bar */}
<div className="bg-white rounded-xl shadow border border-gray-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">

  <div>
    <p className="text-xs font-bold uppercase text-gray-500">
      Signed in as
    </p>

    <p className="text-sm font-bold text-gray-900">
      {managerEmail}
    </p>

    <span className="text-xs font-bold text-green-700">
      Authorized Manager
    </span>
  </div>

  <button
    type="button"
    onClick={() => void handleSignOut()}
    disabled={signingOut}
    className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-bold text-sm disabled:opacity-50"
  >
    {signingOut ? 'Signing out...' : 'Sign Out'}
  </button>

</div>

        {/* Dashboard Header */}
        <AdminHeader
          activeView={activeView}
          setActiveView={setActiveView}
          packages={admin.packages}
          filteredPackages={admin.filteredPackages}
        />

        {isDevelopment && ['intake', 'delivery', 'guard-intake', 'external-pickup'].includes(activeView) && (
          <div className="mb-4 flex justify-end">
            <button type="button" onClick={() => setPreviewDynamicForm(value => !value)} className="rounded-lg border bg-white px-4 py-2 text-sm font-medium">
              {previewDynamicForm ? 'Use Original Form' : 'Preview New Form'}
            </button>
          </div>
        )}

        {activeView === 'data-retention' && <DataRetentionTab />}

        {/* Package Intake Tab */}
        {activeView === 'intake' && (
          (isDevelopment && previewDynamicForm ? (
            <WorkflowForm key="intake" formKey="intake" directory={admin.directory} onSaved={admin.loadAllData} />
          ) : (
            <IntakeTab
            directory={admin.directory}
            onSaved={admin.loadAllData}
          />
          ))
        )}

        {activeView === 'form-config' && (
  <FormConfigurationTab />
)}

        {/* Package Delivery Tab */}
        {activeView === 'delivery' && (
          (isDevelopment && previewDynamicForm ? (
            <WorkflowForm key="delivery" formKey="delivery" directory={admin.directory} onSaved={admin.loadAllData} />
          ) : (
            <DeliveryTab
            packages={admin.packages}
            directory={admin.directory}
            onSaved={admin.loadAllData}
          />
          ))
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
      (isDevelopment && previewDynamicForm ? (
            <WorkflowForm key="external_pickup" formKey="external_pickup" directory={admin.directory} onSaved={admin.loadAllData} />
          ) : (
            <ExternalPickupTab onSaved={admin.loadAllData} />
          ))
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
          (isDevelopment && previewDynamicForm ? (
            <WorkflowForm key="security_guard" formKey="security_guard" directory={admin.directory} onSaved={admin.loadAllData} />
          ) : (
            <SecurityGuardTab
            directory={admin.directory}
            onSaved={admin.loadAllData}
          />
          ))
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

            {/* Bulk Package Actions */}
            <BulkActions
              selectedIds={admin.selectedIds}
              selectedPackages={admin.selectedPackages}
              updatingBulkStatus={admin.updatingBulkStatus}
              deletingBulk={admin.deletingBulk}
              handleBulkStatusUpdate={admin.handleBulkStatusUpdate}
              handleBulkDelete={admin.handleBulkDelete}
            />

            {/* Package Records Table */}
            <PackageTable
              loading={admin.loading}
              filteredPackages={admin.filteredPackages}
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
            />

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

    </main>
  );
}
