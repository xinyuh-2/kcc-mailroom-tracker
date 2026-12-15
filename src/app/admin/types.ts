import type { PackageItem } from '@/types/mailroom';

export type AdminView =
  | `page_${string}`
  | 'data-connections'
  | 'custom-records'
  | 'records'
  | 'intake'
  | 'delivery'
  | 'guards'
  | 'guard-intake'
  | 'unattended'
  | 'staff'
  | 'form-config'
  | 'external-pickup'
  | 'data-retention';

export type PackageStatus =
  | 'Pending'
  | 'Delivered'
  | 'Unattended';

export type StatusFilter = 'All' | PackageStatus;

export type ReviewStatus =
  | 'Awaiting Review'
  | 'Reviewed'
  | 'Resolved';

export type ReviewFilter = 'All' | ReviewStatus;

export type AdminPackageRow = PackageItem & {
  external_pickup_id?: string | null;
  release_method?: string | null;
  intake_completed_at?: string | null;
  manager_notes?: string | null;
  picked_up_by?: string | null;

  // Internal tracking number
  internal_tracking_number?: string | null;

  // Receiving staff information
  received_by_staff_id?: string | null;
  received_by_position?: string | null;

  // Delivering staff information
  delivered_by_staff_id?: string | null;
  delivered_by_position?: string | null;

  // Unattended mail information
  is_unattended?: boolean | null;
  found_building?: string | null;
  found_location?: string | null;
  stored_location?: string | null;

  // Review information
  review_status?: ReviewStatus | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
};

export type MediaModalState = {
  packageId?: string;
  deliveryId?: string | null;
  externalPickupId?: string | null;
  title: string;
  subtitle: string;
  arrivalImageUrls: string[];
  deliveryImageUrls: string[];
  signatureUrl: string | null;
};