'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// Existing shared components
import IntakeTab from '@/components/IntakeTab';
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

export default function AdminDashboardPage() {

const [unlocked, setUnlocked] = useState(false);
const [checkingSession, setCheckingSession] = useState(true);
const [managerEmail, setManagerEmail] = useState('');
const [signingOut, setSigningOut] = useState(false);

  const [activeView, setActiveView] =
    useState<AdminView>('records');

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

        {/* Package Intake Tab */}
        {activeView === 'intake' && (
          <IntakeTab
            directory={admin.directory}
            onSaved={admin.loadAllData}
          />
        )}

        {/* Package Delivery Tab */}
        {activeView === 'delivery' && (
          <DeliveryTab
            packages={admin.packages}
            directory={admin.directory}
            onSaved={admin.loadAllData}
          />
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
          <SecurityGuardTab
            directory={admin.directory}
            onSaved={admin.loadAllData}
          />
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
            search={admin.search}
            setSearch={admin.setSearch}
            statusFilter={admin.statusFilter}
            setStatusFilter={admin.setStatusFilter}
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
