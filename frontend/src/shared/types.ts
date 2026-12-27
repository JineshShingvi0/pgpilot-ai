export type UserRole = "owner" | "student" | "admin";

export type ConsentStatus =
  | "not_required"
  | "pending_parent_consent"
  | "approved"
  | "rejected";

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  is_admin?: boolean;
  auth_provider?: "local" | "google";
  email_verified?: boolean;
  is_minor?: boolean;
  age_verified?: boolean;
  consent_status?: ConsentStatus;
  is_active: boolean;
  created_at: string;
}

export interface AuthTokenResponse {
  user: UserProfile;
  requires_parent_consent?: boolean;
  parent_email_masked?: string | null;
  consent_email_sent?: boolean;
  access_token?: string | null;
  refresh_token?: string | null;
  token_type: "bearer";
  expires_in?: number | null;
}

export interface AuthConfigResponse {
  google_enabled: boolean;
  google_client_id: string | null;
  password_registration_enabled: boolean;
}

export interface GoogleAuthResponse {
  requires_onboarding: boolean;
  requires_parent_consent?: boolean;
  consent_email_sent?: boolean;
  parent_email_masked?: string | null;
  email?: string | null;
  full_name?: string | null;
  user?: UserProfile | null;
  access_token?: string | null;
  refresh_token?: string | null;
  token_type?: "bearer";
  expires_in?: number | null;
}

export interface ParentConsentDetailsResponse {
  minor_full_name: string;
  minor_email_masked: string;
  minor_role: UserRole;
  minor_age: number;
  parent_email_masked: string;
  google_verification_required: boolean;
  expires_at: string;
}

export interface ParentConsentActionResponse {
  status: "approved" | "rejected";
  message: string;
}

export interface ParentConsentResendResponse {
  email_sent: boolean;
  parent_email_masked: string;
  message: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface StudentLookupItem {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  has_active_tenancy: boolean;
}

export type GenderType = "male" | "female" | "coed";
export type RoomType = "single" | "double" | "triple" | "dorm";
export type BedStatus = "vacant" | "occupied" | "reserved" | "maintenance";

export interface BedOut {
  id: string;
  room_id: string;
  bed_label: string;
  status: BedStatus;
  monthly_rent_override: number | null;
  effective_monthly_rent: number;
  current_tenancy_id: string | null;
  current_student_name: string | null;
}

export interface RoomOut {
  id: string;
  property_id: string;
  room_number: string;
  floor: number;
  room_type: RoomType;
  max_occupancy: number;
  base_monthly_rent: number;
  beds: BedOut[];
}

export interface PropertyOut {
  id: string;
  owner_id: string;
  name: string;
  address_line: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  gender_type: GenderType;
  default_security_deposit: number;
  rent_due_day: number;
  upi_id: string | null;
  upi_qr_image: string | null;
  amenities: string[];
  is_active: boolean;
  total_rooms: number;
  total_beds: number;
  occupied_beds: number;
  vacant_beds: number;
  occupancy_rate: number;
  created_at: string;
}

export interface PropertyDetailOut extends PropertyOut {
  rooms: RoomOut[];
}

export type TenancyStatus = "active" | "notice_period" | "moved_out" | "cancelled";
export type DepositStatus =
  | "pending"
  | "paid"
  | "partially_refunded"
  | "refunded"
  | "forfeited";

export interface TenancyOut {
  id: string;
  student_id: string;
  student_name: string | null;
  property_id: string;
  property_name: string | null;
  property_area: string | null;
  room_id: string;
  room_number: string | null;
  bed_id: string;
  bed_label: string | null;
  status: TenancyStatus;
  move_in_date: string;
  expected_move_out_date: string | null;
  actual_move_out_date: string | null;
  monthly_rent: number;
  security_deposit_amount: number;
  deposit_status: DepositStatus;
  billing_cycle_day: number;
  unpaid_dues_total: number;
  created_at: string;
}

export interface MyTenanciesResponse {
  active_tenancy: TenancyOut | null;
  past_tenancies: TenancyOut[];
}

export interface MoveOutPreviewResponse {
  tenancy_id: string;
  student_name: string;
  move_out_date: string;
  security_deposit_held: number;
  unpaid_rent_total: number;
  open_ledger_items: {
    id: string;
    charge_type: string;
    billing_month: string | null;
    balance_due: number;
    due_date: string;
    status: string;
  }[];
  suggested_damage_deduction: number;
  estimated_net_refundable: number;
}

export interface MoveOutConfirmResponse {
  tenancy_id: string;
  tenancy_status: "moved_out";
  bed_id: string;
  bed_status: "vacant";
  settlement: {
    id: string;
    security_deposit_held: number;
    unpaid_rent_deduction: number;
    damage_deduction: number;
    other_deductions: number;
    net_refundable_amount: number;
    deduction_notes: string | null;
    settlement_status: "finalized" | "refunded";
    settled_at: string;
  };
}

export type LedgerStatus = "pending" | "partial" | "paid" | "overdue" | "waived";
export type ChargeType = "rent" | "security_deposit" | "other";

export interface RentLedgerOut {
  id: string;
  tenancy_id: string;
  student_id: string;
  student_name: string | null;
  property_id: string;
  property_name: string | null;
  room_number: string | null;
  bed_label: string | null;
  charge_type: ChargeType;
  billing_month: string | null;
  amount_due: number;
  amount_paid: number;
  balance_due: number;
  due_date: string;
  status: LedgerStatus;
  created_at: string;
}

export interface CreatePaymentOrderResponse {
  payment_order_id: string;
  ledger_entry_id: string;
  gateway: string;
  gateway_order_id: string;
  amount: number;
  amount_paise: number;
  currency: string;
  key_id: string;
  status: string;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
}

export interface PaymentOut {
  id: string;
  ledger_entry_id: string;
  student_id: string | null;
  property_id: string | null;
  amount: number;
  payment_method: string;
  gateway_payment_id: string | null;
  reference_number: string | null;
  status: string;
  receipt_number: string | null;
  paid_at: string;
}

export interface PaymentConfirmResponse {
  payment: PaymentOut;
  ledger_status: LedgerStatus;
  remaining_balance: number;
  receipt: {
    id: string;
    receipt_number: string;
    issued_at: string;
  };
}

export interface ReceiptDetailOut {
  id: string;
  receipt_number: string;
  payment_id: string;
  student_name: string;
  property_name: string;
  room_number: string;
  bed_label: string;
  charge_type: string;
  billing_month: string | null;
  amount_paid: number;
  payment_method: string;
  gateway_payment_id: string | null;
  paid_at: string;
  issued_at: string;
}

export type ComplaintCategory =
  | "plumbing"
  | "electrical"
  | "wifi"
  | "cleaning"
  | "furniture"
  | "appliance"
  | "security"
  | "other";
export type ComplaintPriority = "low" | "medium" | "high" | "urgent";
export type ComplaintStatus = "open" | "in_progress" | "resolved";

export interface ComplaintOut {
  id: string;
  property_id: string;
  property_name: string | null;
  room_id: string;
  room_number: string | null;
  bed_id: string | null;
  student_id: string;
  student_name: string | null;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  title: string;
  description: string;
  status: ComplaintStatus;
  assigned_to_name: string | null;
  assigned_to_phone: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComplaintTimelineEventOut {
  actor_role: string;
  action: string;
  details: Record<string, unknown>;
  occurred_at: string;
}

export interface RoomComplaintHistoryResponse {
  room_id: string;
  room_number: string;
  property_name: string;
  total_complaints: number;
  open_complaints: number;
  top_category: string | null;
  items: ComplaintOut[];
}

export interface PortfolioKPIs {
  total_properties: number;
  total_beds: number;
  occupied_beds: number;
  vacant_beds: number;
  maintenance_beds: number;
  notice_period_beds: number;
  occupancy_rate: number;
  expected_monthly_revenue: number;
  collected_revenue: number;
  overdue_amount: number;
  collection_rate: number;
  open_complaints: number;
}

export interface PropertyAnalyticsSummary {
  property_id: string;
  name: string;
  area: string;
  total_beds: number;
  occupied_beds: number;
  vacant_beds: number;
  occupancy_rate: number;
  expected_revenue: number;
  collected_revenue: number;
  collection_rate: number;
  open_complaints: number;
}

export interface PortfolioAnalyticsResponse {
  billing_month: string;
  kpis: PortfolioKPIs;
  properties: PropertyAnalyticsSummary[];
}

export interface RevenueTrendPoint {
  billing_month: string;
  expected_revenue: number;
  collected_revenue: number;
  collection_rate: number;
}

export interface AIQueryResponse {
  answer: string;
  queries_executed: string[];
  grounded_data: Record<string, unknown>;
  generated_at: string;
}

export type RiskType = "vacancy" | "payment" | "maintenance";
export type RiskUrgency = "low" | "medium" | "high" | "critical";
export type RiskStatus = "active" | "acknowledged" | "resolved";

export interface RiskAlertOut {
  id: string;
  property_id: string;
  property_name: string | null;
  risk_type: RiskType;
  score: number;
  urgency: RiskUrgency;
  entity_type: string;
  entity_id: string;
  reason: string;
  recommended_action: string;
  status: RiskStatus;
  detected_at: string;
  resolved_at: string | null;
}

export interface WeeklyReportSummaryOut {
  id: string;
  week_start: string;
  week_end: string;
  occupancy_rate: number;
  collection_rate: number;
  collected_amount: number;
  open_complaints_count: number;
  active_high_risks_count: number;
  generated_at: string;
}

export interface WeeklyReportDetailOut {
  id: string;
  week_start: string;
  week_end: string;
  summary: {
    occupancy: {
      total_beds: number;
      occupied_beds: number;
      vacant_beds: number;
      occupancy_rate: number;
      move_ins: number;
      move_outs: number;
      upcoming_notice_outs_30d: number;
    };
    collections: {
      total_billed_this_month: number;
      collected_this_week: number;
      collected_month_to_date: number;
      collection_rate: number;
      overdue_total: number;
    };
    complaints: {
      opened_this_week: number;
      resolved_this_week: number;
      currently_open: number;
      top_categories: { category: string; count: number }[];
    };
    top_risks: {
      risk_type: RiskType;
      urgency: RiskUrgency;
      reason: string;
      recommended_action: string;
    }[];
  };
  executive_summary: string;
  generated_at: string;
}

export interface PaymentConfigResponse {
  razorpay_configured: boolean;
  sandbox_enabled: boolean;
  default_gateway: "razorpay" | "sandbox";
}

export interface LedgerUPIInfoResponse {
  ledger_entry_id: string;
  property_id: string;
  property_name: string;
  upi_id: string | null;
  upi_qr_image: string | null;
}

export interface UPISubmissionOut {
  id: string;
  ledger_entry_id: string;
  student_id: string;
  student_name: string;
  property_id: string;
  property_name: string;
  room_number: string | null;
  bed_label: string | null;
  charge_type: string;
  amount: number;
  utr_number: string;
  notes: string | null;
  status: "pending" | "approved" | "rejected";
  review_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface PlatformMonetizationOut {
  rent_commission_percent: number;
  move_in_booking_fee: number;
  per_bed_saas_fee: number;
  updated_at: string;
}

export interface AdminPlatformKPIs {
  total_owners: number;
  active_owners: number;
  total_students: number;
  active_students: number;
  onboarded_residents: number;
  pending_consent_students: number;
  total_properties: number;
  total_beds: number;
  occupied_beds: number;
  occupancy_rate: number;
  total_gmv_collected: number;
  total_platform_earned: number;
  accrued_unsettled: number;
  settled_revenue: number;
  rent_commission_earned: number;
  move_in_fees_earned: number;
  saas_fees_earned: number;
  projected_monthly_saas: number;
}

export interface AdminOwnerRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_active: boolean;
  email_verified: boolean;
  properties_count: number;
  total_beds: number;
  occupied_beds: number;
  active_residents: number;
  gmv_collected: number;
  platform_earned: number;
  accrued_unsettled: number;
  created_at: string;
}

export interface AdminStudentRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  auth_provider: string;
  email_verified: boolean;
  consent_status: string;
  is_active: boolean;
  active_pg_name: string | null;
  active_unit: string | null;
  created_at: string;
}

export interface PlatformEarningOut {
  id: string;
  source_type: "rent_commission" | "move_in_fee" | "saas_subscription";
  owner_id: string;
  owner_name: string;
  property_id: string | null;
  property_name: string | null;
  reference_id: string;
  gross_amount: number;
  commission_rate: number;
  earned_amount: number;
  description: string;
  status: "accrued" | "settled";
  settled_at: string | null;
  created_at: string;
}

export interface AdminOverviewResponse {
  kpis: AdminPlatformKPIs;
  monetization: PlatformMonetizationOut;
  owners: AdminOwnerRow[];
  students: AdminStudentRow[];
  earnings: PlatformEarningOut[];
}

export interface AdminActionResponse {
  message: string;
  affected_count: number;
  amount_inr: number;
}

export interface PGDiscoveryRoomOption {
  room_type: RoomType;
  people_allowed: number;
  min_monthly_rent: number;
  max_monthly_rent: number;
  vacant_beds: number;
  total_beds: number;
}

export interface PGDiscoveryOut {
  id: string;
  name: string;
  address_line: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  gender_type: GenderType;
  security_deposit_amount: number;
  rent_due_day: number;
  rent_due_window: string;
  min_monthly_rent: number | null;
  max_monthly_rent: number | null;
  amenities: string[];
  vacant_beds_total: number;
  total_beds: number;
  room_options: PGDiscoveryRoomOption[];
  existing_request_status: "pending" | "approved" | "rejected" | "cancelled" | null;
}

export interface PGDiscoveryListResponse {
  items: PGDiscoveryOut[];
  total: number;
  limit: number;
  offset: number;
  available_localities: string[];
}

export type StayRequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface StayRequestOut {
  id: string;
  student_id: string;
  student_name: string;
  student_email: string | null;
  student_phone: string | null;
  property_id: string;
  property_name: string;
  property_area: string;
  property_city: string;
  gender_type: GenderType;
  preferred_room_type: RoomType;
  people_allowed: number;
  monthly_rent_estimate: number | null;
  security_deposit_amount: number;
  rent_due_day: number;
  rent_due_window: string;
  preferred_move_in_date: string;
  occupants_count: number;
  student_notes: string | null;
  status: StayRequestStatus;
  owner_response_note: string | null;
  responded_at: string | null;
  created_at: string;
}

export interface UserSessionOut {
  id: string;
  device_name: string;
  user_agent: string;
  ip_masked: string;
  region: string;
  is_active: boolean;
  is_current: boolean;
  created_at: string;
  last_seen_at: string;
  revoked_at: string | null;
  revoked_reason: string | null;
}

export interface SessionListResponse {
  single_device_enforced: boolean;
  sessions: UserSessionOut[];
}

export interface SessionRevokeResponse {
  revoked_count: number;
  message: string;
}

export interface SecurityAuditEvent {
  event_type: string;
  severity: string;
  actor_id: string | null;
  actor_role: string | null;
  ip_address: string | null;
  path: string | null;
  outcome: string;
  details: Record<string, unknown>;
  recorded_at: string;
}

export interface AdminSystemStatus {
  region: string;
  instance_id: string;
  security_controls: Record<string, boolean | number>;
  quotas: Record<string, number>;
  priority_queues: {
    p0_critical: number;
    p1_high: number;
    p2_low: number;
    dlq: number;
  };
}
