'use client';

import { resolveMediaReference } from '@/lib/universalMedia';
import {
  useEffect,
  useMemo,
  useState,
  useCallback,

} from 'react';

import type { FormEvent } from 'react';

import { supabase } from '@/lib/supabase';
import {
  hawaiiDate,
  matchesDateFilter,
  type DateField,
} from '../components/RecordsCalendar';
import type { DirectoryEntry } from '@/types/mailroom';

import type {
  AdminPackageRow,
  PackageStatus,
  StatusFilter,
  MediaModalState,

} from '../types';

import {
  normalizeList,
  extractSignatureRaw,
  resolveSignedUrl,
  resolveSignatureSource,

} from '../utils/mediaUtils';

// Advance by the actual returned count to respect server-side row limits.
async function fetchAllRows<T>(
  source: string,
  query: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 500;
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + pageSize - 1);
    if (error) throw new Error(`${source}: ${error.message}`);
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

export function useAdminPackages(unlocked: boolean) {
  // ==========================================
  // STATE
  // ==========================================
  const [packages, setPackages] = useState<AdminPackageRow[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  // Search and filtering
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>('All');
  const [dateField, setDateField] = useState<DateField>('received_at');
  const [selectedDate, setSelectedDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  function clearDateFilters() {
    setSelectedDate('');
    setStartDate('');
    setEndDate('');
    setSelectedMonth('');
  }

  // Selection and bulk operations
  const [rawSelectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [updatingBulkStatus, setUpdatingBulkStatus] = useState(false);
  const [updatingRowId, setUpdatingRowId] =
    useState<string | null>(null);
  // Editing
  const [editingPkg, setEditingPkg] =
    useState<AdminPackageRow | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [reviewingPkg, setReviewingPkg] =
    useState<AdminPackageRow | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  // Media modal
  const [mediaModal, setMediaModal] =
    useState<MediaModalState | null>(null);
  // ==========================================
  // LOAD DATABASE RECORDS
  // ==========================================
  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [packageRows, deliveryRows, directoryRows] = await Promise.all([
        fetchAllRows('Packages', (from, to) => supabase
          .from('packages').select('*').is('deleted_at', null)
          .order('received_at', { ascending: false })
          .order('id', { ascending: true }).range(from, to)),
        fetchAllRows('Deliveries', (from, to) => supabase
          .from('deliveries').select('id, signature_url, photo_url, photo_urls')
          .order('id', { ascending: true }).range(from, to)),
        fetchAllRows('Directory', (from, to) => supabase
          .from('recipient_directory').select('*')
          .order('name', { ascending: true })
          .order('id', { ascending: true }).range(from, to)),
      ]);
      const deliveryById = new Map<
        string,
        {
          signature_url: string | null;
          photo_url: string | null;
          photo_urls: string[];
        }
      >();
      for (const del of deliveryRows) {
        if (del.id) {
          const delUrls =
            Array.isArray(del.photo_urls) &&
            del.photo_urls.length > 0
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
      const mergedPackages: AdminPackageRow[] =
        packageRows.map((pkg) => {
          const linkedDelivery = pkg.delivery_id
            ? deliveryById.get(pkg.delivery_id)
            : undefined;
          const intakeUrls =
            Array.isArray(pkg.photo_urls) &&
            pkg.photo_urls.length > 0
              ? pkg.photo_urls
              : pkg.photo_url
                ? [pkg.photo_url]
                : [];
          const deliveryUrls =
            Array.isArray(pkg.delivery_photo_urls) &&
            pkg.delivery_photo_urls.length > 0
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
            photo_url:
              intakeUrls[0] ?? pkg.photo_url ?? null,
            photo_urls: intakeUrls,
            signature_url:
              pkg.signature_url ||
              linkedDelivery?.signature_url ||
              null,
            delivery_photo_url:
              deliveryUrls[0] ??
              linkedDelivery?.photo_url ??
              null,
            delivery_photo_urls: deliveryUrls,
            manager_notes: pkg.manager_notes ?? '',
          };
        });
      setPackages(mergedPackages);
      setSelectedIds((prev) =>
        prev.filter((id) =>
          mergedPackages.some((p) => String(p.id) === id)
        )
      );
      setDirectory(directoryRows as DirectoryEntry[]);
    } catch (error) {
      console.error('Record refresh failed:', error);
      alert('Could not refresh all records. Previously loaded records were retained. Please reload before making changes.');
    } finally {
      setLoading(false);
    }
  }, []);
  // Load records after manager unlocks the dashboard
  useEffect(() => {
    if (unlocked) {
      void loadAllData();
    }
  }, [unlocked, loadAllData]);
  // ==========================================
  // SEARCH AND FILTERING
  // ==========================================
  const calendarPackages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packages.filter((p) => {
      const matchesStatus =
        statusFilter === 'All' ||
        p.status === statusFilter;
      if (!q) {
        return matchesStatus;
      }
      const pickedUpBy =
        typeof p.picked_up_by === 'string'
          ? p.picked_up_by
          : '';
      const managerComment =
        typeof p.manager_notes === 'string'
          ? p.manager_notes
          : '';
      const matchesSearch =
        p.release_method?.toLowerCase().includes(q) ||
        (p.external_pickup_id ? "external pickup" : p.delivery_id ? "internal delivery" : "").includes(q) ||
        p.internal_tracking_number?.toLowerCase().includes(q) ||
        p.found_building?.toLowerCase().includes(q) ||
        p.found_location?.toLowerCase().includes(q) ||
        p.stored_location?.toLowerCase().includes(q) ||
        p.reviewed_by?.toLowerCase().includes(q) ||
        p.review_status?.toLowerCase().includes(q) ||
        p.tracking_number?.toLowerCase().includes(q) ||
        p.recipient_name?.toLowerCase().includes(q) ||
        p.recipient_email?.toLowerCase().includes(q) ||
        p.building?.toLowerCase().includes(q) ||
        p.room_number?.toLowerCase().includes(q) ||
        p.carrier?.toLowerCase().includes(q) ||
        p.received_by?.toLowerCase().includes(q) ||
        p.delivered_by?.toLowerCase().includes(q) ||
        pickedUpBy.toLowerCase().includes(q) ||
        managerComment.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [packages, search, statusFilter]);

  const filteredPackages = useMemo(() => {
  const hasDateFilter = Boolean(
    selectedDate ||
    startDate ||
    endDate ||
    selectedMonth
  );

  return calendarPackages
    .filter((p) => {
      const date = hawaiiDate(p[dateField]);

      if (hasDateFilter && !date) return false;

      // Calendar: day, week, month or custom range
      if (
        selectedDate &&
        !matchesDateFilter(p[dateField], selectedDate)
      ) {
        return false;
      }

      // Existing month filter
      if (
        selectedMonth &&
        !date.startsWith(selectedMonth + '-')
      ) {
        return false;
      }

      // Existing custom date filters
      if (startDate && date < startDate) return false;
      if (endDate && date > endDate) return false;

      return true;
    })
    .sort((a, b) => {
      const aTime = Date.parse(a[dateField] || '');
      const bTime = Date.parse(b[dateField] || '');

      if (!Number.isFinite(aTime)) {
        return Number.isFinite(bTime) ? 1 : 0;
      }

      if (!Number.isFinite(bTime)) return -1;

      return sortOrder === 'newest'
        ? bTime - aTime
        : aTime - bTime;
    });
}, [
  calendarPackages,
  dateField,
  selectedDate,
  selectedMonth,
  startDate,
  endDate,
  sortOrder,
]);
  useEffect(() => {
    setSelectedIds([]);
  }, [search, statusFilter, dateField, selectedDate, selectedMonth, startDate, endDate, sortOrder]);

  // ==========================================
  // PACKAGE SELECTION
  // ==========================================
  const filteredIds = useMemo(
    () => filteredPackages.map((p) => String(p.id)),
    [filteredPackages]
  );
  const selectedIds = useMemo(() => {
    const visible = new Set(filteredIds);
    return rawSelectedIds.filter((id) => visible.has(id));
  }, [rawSelectedIds, filteredIds]);

  const allFilteredSelected =
    filteredIds.length > 0 &&
    filteredIds.every((id) => selectedIds.includes(id));
  const selectedPackages = useMemo(
  () =>
    filteredPackages.filter((p) =>
      selectedIds.includes(String(p.id))
    ),
  [filteredPackages, selectedIds]
);
  function toggleRowSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id]
    );
  }
  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds((prev) =>
        prev.filter((id) => !filteredIds.includes(id))
      );
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev.filter((id) => filteredIds.includes(id)), ...filteredIds]))
      );
    }
  }
  // ==========================================
  // INDIVIDUAL STATUS UPDATE
  // ==========================================
  async function handleQuickStatusChange(
    pkg: AdminPackageRow,
    nextStatus: PackageStatus
  ) {
    if (pkg.status === nextStatus) {
      return;
    }
    if (pkg.external_pickup_id || pkg.delivery_id) {
      alert("Linked release records cannot be changed through quick status updates.");
      return;
    }
    const rowId = String(pkg.id);
    setUpdatingRowId(rowId);
    const payload: Record<string, unknown> = {
      status: nextStatus,
      delivered_at:
        nextStatus === 'Delivered'
          ? pkg.delivered_at || new Date().toISOString()
          : null,
    };
    const { error, count } = await supabase
      .from('packages')
      .update(payload, { count: 'exact' })
      .eq('id', pkg.id)
      .is('deleted_at', null)
      .is('external_pickup_id', null)
      .is('delivery_id', null);
    setUpdatingRowId(null);
    if (error) {
      alert('Failed to update status: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'Status update did not affect any rows. Check your Supabase RLS UPDATE policy on the packages table.'
      );
      return;
    }
    await loadAllData();
  }
  // ==========================================
  // BULK STATUS UPDATE
  // ==========================================
  async function handleBulkStatusUpdate(
    nextStatus: PackageStatus
  ) {
    if (selectedIds.length === 0) {
      return;
    }
    if (selectedPackages.some(p => p.external_pickup_id || p.delivery_id)) {
      alert("Remove linked release records from the selection before changing status.");
      return;
    }
    setUpdatingBulkStatus(true);
    const payload: Record<string, unknown> = {
      status: nextStatus,
      delivered_at:
        nextStatus === 'Delivered'
          ? new Date().toISOString()
          : null,
    };
    const { error, count } = await supabase
      .from('packages')
      .update(payload, { count: 'exact' })
      .in('id', selectedIds)
      .is('deleted_at', null)
      .is('external_pickup_id', null)
      .is('delivery_id', null);
    setUpdatingBulkStatus(false);
    if (error) {
      alert('Bulk status update failed: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'No rows were updated. Check your Supabase RLS UPDATE policy on the packages table.'
      );
      return;
    }
    await loadAllData();
  }
  // ==========================================
  // OPEN PACKAGE MEDIA
  // ==========================================
  async function openPackageMedia(
    pkg: AdminPackageRow
  ) {
    const rec =
      pkg as AdminPackageRow & Record<string, unknown>;
    const rawArrival = Array.from(
      new Set([
        ...normalizeList(rec.photo_urls),
        ...normalizeList(pkg.photo_url),
      ])
    );
    const rawDelivery = Array.from(
      new Set([
        ...normalizeList(rec.delivery_photo_urls),
        ...normalizeList(pkg.delivery_photo_url),
      ])
    );
    const [arrivalImageUrls, deliveryImageUrls] =
      await Promise.all([
        Promise.all(rawArrival.map(resolveSignedUrl)),
        Promise.all(rawDelivery.map(resolveSignedUrl)),
      ]);
    const rawSig = extractSignatureRaw(rec);
    let resolvedSig: string | null = null;
    if (pkg.external_pickup_id) {
      const { data, error } = await supabase.from('external_pickups')
        .select('signature_url').eq('id', pkg.external_pickup_id).maybeSingle();
      if (error) alert('Could not load pickup signature: ' + error.message);
      else if (data?.signature_url) {
        try { resolvedSig = await resolveMediaReference(data.signature_url, 'external-pickup-signatures'); }
        catch { alert('Could not open pickup signature.'); }
      }
    } else {
      resolvedSig = (await resolveSignatureSource(rawSig)) || null;
    }
    setMediaModal({
      packageId: pkg.id,
      deliveryId: pkg.delivery_id,
      externalPickupId: pkg.external_pickup_id,
      title: `Package #${pkg.internal_tracking_number || pkg.tracking_number}`,
      subtitle: `${pkg.recipient_name || 'Unknown'} • ${pkg.building || ''} ${pkg.room_number || ''}`,
      arrivalImageUrls:
        arrivalImageUrls.filter(Boolean),
      deliveryImageUrls:
        deliveryImageUrls.filter(Boolean),
      signatureUrl: resolvedSig || null,
    });
  }
  // ==========================================
  // SAVE PACKAGE EDIT
  // ==========================================
  async function handleSaveEdit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    if (!editingPkg) {
      return;
    }
    const original = packages.find(p => p.id === editingPkg.id);
    if (!original) return;
    if ((original.external_pickup_id || original.delivery_id) && original.status !== editingPkg.status) {
      alert('Status cannot be changed for a linked release record.');
      return;
    }
    setSavingEdit(true);
    const { error, count } = await supabase
      .from('packages')
      .update({
        tracking_number: editingPkg.tracking_number,
        recipient_name: editingPkg.recipient_name,
        recipient_email: editingPkg.recipient_email,
        building: editingPkg.building,
        room_number: editingPkg.room_number,
        carrier: editingPkg.carrier,
        carrier_type: editingPkg.carrier_type,
        received_by: editingPkg.received_by,
        delivered_by: editingPkg.delivered_by || null,
        picked_up_by: editingPkg.picked_up_by || null,
        ...(original.external_pickup_id || original.delivery_id ? {} : {
          status: editingPkg.status,
          delivered_at: editingPkg.status === 'Delivered'
            ? editingPkg.delivered_at || new Date().toISOString() : null,
        }),
        notes: editingPkg.notes,
        manager_notes: editingPkg.manager_notes || null,
      }, { count: 'exact' })
      .eq('id', editingPkg.id)
      .is('deleted_at', null);
    setSavingEdit(false);
    if (error) {
      alert('Failed to update record: ' + error.message);
      return;
    }
    if (count !== 1) {
      alert('Record is no longer available for editing.');
      await loadAllData();
      return;
    }
    setEditingPkg(null);
    await loadAllData();
  }
  // ==========================================
  // SAVE UNATTENDED MAIL REVIEW
  // ==========================================
  async function handleSaveReview() {
    if (!reviewingPkg || savingReview) return;
    const pkg = reviewingPkg;
    const reviewStatus = pkg.review_status || 'Awaiting Review';
    const reviewer = pkg.reviewed_by?.trim() || '';
    const completedReview = reviewStatus !== 'Awaiting Review';
    if (completedReview && !reviewer) {
      alert('Please enter the reviewing staff member’s name.');
      return;
    }
    if (pkg.recipient_email?.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pkg.recipient_email.trim())) {
      alert('Please enter a valid recipient email address.');
      return;
    }
    setSavingReview(true);
    try {
      const { error, count } = await supabase
        .from('packages')
        .update({
          tracking_number: pkg.tracking_number?.trim() || '',
          carrier: pkg.carrier || 'Unknown',
          carrier_type: pkg.carrier_type || '',
          recipient_name: pkg.recipient_name || '',
          recipient_email: pkg.recipient_email?.trim() || '',
          building: pkg.building || '',
          room_number: pkg.room_number || '',
          found_building: pkg.found_building?.trim() || null,
          found_location: pkg.found_location?.trim() || null,
          stored_location: pkg.stored_location?.trim() || null,
          manager_notes: pkg.manager_notes || null,
          review_status: reviewStatus,
          reviewed_by: completedReview ? reviewer : null,
          reviewed_at: completedReview ? new Date().toISOString() : null,
        }, { count: 'exact' })
        .eq('id', pkg.id)
      .is('deleted_at', null)
        .or('is_unattended.eq.true,status.eq.Unattended');
      if (error) throw error;
      if (count !== 1) {
        alert('Review was not confirmed saved. Check the package and Supabase UPDATE policy.');
        return;
      }
      setReviewingPkg(null);
      await loadAllData();
    } catch (error) {
      console.error('Review save failed:', error);
      alert('Review update or refresh failed. Check the record before retrying.');
    } finally {
      setSavingReview(false);
    }
  }
  // ==========================================
  // DELETE INDIVIDUAL PACKAGE
  // ==========================================
  async function handleDeletePackage(
    pkg: AdminPackageRow
  ) {
    const confirmed = window.confirm(
      `Delete package ${pkg.tracking_number} for ${pkg.recipient_name}? This cannot be undone.`
    );
    if (!confirmed) {
      return;
    }
    const { error, count } = await supabase
      .from('packages')
      .delete({ count: 'exact' })
      .eq('id', pkg.id)
      .is('deleted_at', null);
    if (error) {
      alert('Delete failed: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'Delete did not remove any rows. Check your Supabase RLS DELETE policy on the packages table.'
      );
      return;
    }
    setSelectedIds((prev) =>
      prev.filter((id) => id !== String(pkg.id))
    );
    await loadAllData();
  }
  // ==========================================
  // BULK DELETE
  // ==========================================
  async function handleBulkDelete() {
    if (selectedIds.length === 0) {
      return;
    }
    const confirmed = window.confirm(
      `Delete ${selectedIds.length} selected package record(s)? This cannot be undone.`
    );
    if (!confirmed) {
      return;
    }
    setDeletingBulk(true);
    const { error, count } = await supabase
      .from('packages')
      .delete({ count: 'exact' })
      .in('id', selectedIds)
      .is('deleted_at', null);
    setDeletingBulk(false);
    if (error) {
      alert('Bulk delete failed: ' + error.message);
      return;
    }
    if (count === 0) {
      alert(
        'No rows were deleted. Check your Supabase RLS DELETE policy on the packages table.'
      );
      return;
    }
    setSelectedIds([]);
    await loadAllData();
  }
  // ==========================================
  // EXPOSE STATE AND FUNCTIONS
  // ==========================================
  return {
    // Database records
    packages,
    directory,
    loading,
    loadAllData,
    // Search and filtering
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    filteredPackages,
    calendarPackages,
    dateField,
    setDateField,
    selectedDate,
    setSelectedDate,
    selectedMonth,
    setSelectedMonth,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    sortOrder,
    setSortOrder,
    clearDateFilters,
    // Selection
    selectedIds,
    selectedPackages,
    allFilteredSelected,
    toggleRowSelection,
    toggleSelectAllFiltered,
    // Status updates
    updatingRowId,
    updatingBulkStatus,
    handleQuickStatusChange,
    handleBulkStatusUpdate,
    // Deletion
    deletingBulk,
    handleDeletePackage,
    handleBulkDelete,
    // Editing
    editingPkg,
    setEditingPkg,
    savingEdit,
    handleSaveEdit,
    // Unattended mail review
    reviewingPkg,
    setReviewingPkg,
    savingReview,
    handleSaveReview,
    // Media
    mediaModal,
    setMediaModal,
    openPackageMedia,
  };

}

