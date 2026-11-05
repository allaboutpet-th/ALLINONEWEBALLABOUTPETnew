export type AccessLevel = 'none' | 'view' | 'full';

export type ModuleKey =
  | 'dashboard'
  | 'my_day'
  | 'attendance'
  | 'salary'
  | 'sales'
  | 'stock'
  | 'purchasing'
  | 'online'
  | 'marketing'
  | 'customer_service'
  | 'order_center'
  | 'store_evaluation'
  | 'user_management'
  | 'branch_management'
  | 'data_tables'
  | 'calculator'
  | 'system_settings';

export type RoleKey =
  | 'owner'
  | 'super_admin'
  | 'admin'
  | 'manager'
  | 'stock'
  | 'purchasing'
  | 'online'
  | 'marketing'
  | 'cs'
  | 'finance'
  | 'employee';

export type ProfileStatus = 'pending' | 'active' | 'inactive';
export type EmploymentType = 'daily' | 'monthly';

export interface Branch {
  id: string;
  name: string;
  short_code: string;
  address: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  key: RoleKey;
  name: string;
  sort_order: number;
}

export interface ModuleDef {
  id: string;
  key: ModuleKey;
  name: string;
  name_en: string;
  category: string;
  icon: string;
  sort_order: number;
}

export type SalaryPayType = 'monthly' | 'daily';
export type SalaryOTType = 'multiplier' | 'fixed';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  position: string | null;
  avatar_url: string | null;
  employment_type: EmploymentType;
  status: ProfileStatus;
  default_branch_id: string | null;
  birthday: string | null;
  bank_account: string | null;
  salary_pay_type: SalaryPayType;
  salary_ot_type: SalaryOTType | null;
  salary_ot_value: number;
  base_salary_rate: number;
  qr_code_url: string | null;
  usual_shift_id: string | null;
  /** Name in the work-schedule sheet; links the person to their row. */
  nickname?: string | null;
  /** False for shop/test accounts: never counted as absent. */
  track_attendance?: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserRole {
  id: string;
  user_id: string;
  role_id: string;
  role?: Role;
}

export interface Notification {
  id: string;
  user_id: string;
  entity_type: string;
  entity_id: string | null;
  event_type: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  table_name: string;
  record_id: string | null;
  action: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}

export interface Customer {
  id: string;
  phone: string | null;
  name: string | null;
  note: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

// ---- My Day ----

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  due_date: string | null;
  due_time: string | null;
  reminder_at: string | null;
  is_recurring: boolean;
  recurrence_pattern: string | null;
  is_pinned: boolean;
  is_starred: boolean;
  created_by: string;
  branch_id: string | null;
  completed_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  task_assignees?: TaskAssignee[];
}

export interface TaskAssignee {
  id: string;
  task_id: string;
  user_id: string;
  profile?: Profile;
}

// ---- Attendance ----

export interface Shift {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  branch_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ShiftAssignment {
  id: string;
  user_id: string;
  shift_id: string;
  branch_id: string | null;
  assignment_date: string;
  note: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  shift?: Shift;
  profile?: Profile;
}

export interface AttendanceRecord {
  id: string;
  user_id: string;
  shift_id: string | null;
  branch_id: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  gps_lat_in: number | null;
  gps_lng_in: number | null;
  gps_lat_out: number | null;
  gps_lng_out: number | null;
  is_late: boolean;
  late_minutes: number;
  is_early_leave: boolean;
  early_leave_minutes: number;
  work_hours: number;
  ot_minutes: number;
  ot_request_id: string | null;
  status: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequest {
  id: string;
  user_id: string;
  leave_type: 'sick' | 'personal' | 'vacation';
  start_date: string;
  end_date: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  approver_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OTRequest {
  id: string;
  user_id: string;
  date: string;
  start_time: string;
  end_time: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  approver_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeeklyOff {
  id: string;
  user_id: string;
  day_of_week: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type HolidayType = 'national' | 'religious' | 'company';

export interface Holiday {
  id: string;
  name: string;
  date: string;
  type: HolidayType;
  branch_id: string | null;
  is_active: boolean;
  note: string | null;
  created_at: string;
}

// ---- Salary ----

export interface SalaryRecord {
  id: string;
  user_id: string;
  branch_id: string | null;
  period_start: string;
  period_end: string;
  employment_type: EmploymentType;
  base_salary: number;
  ot_pay: number;
  late_deduction: number;
  early_leave_deduction: number;
  advance_deduction: number;
  loan_deduction: number;
  net_pay: number;
  work_days: number;
  status: 'draft' | 'calculated' | 'paid' | 'locked';
  is_locked: boolean;
  employee_name: string | null;
  employee_position: string | null;
  employee_phone: string | null;
  employee_email: string | null;
  calculated_at: string | null;
  calculated_by: string | null;
  paid_at: string | null;
  salary_pay_type_snapshot: string | null;
  salary_ot_type_snapshot: string | null;
  salary_ot_value_snapshot: number | null;
  base_rate_snapshot: number | null;
  created_at: string;
  updated_at: string;
}

export interface Advance {
  id: string;
  user_id: string;
  amount: number;
  date: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  approved_by: string | null;
  approved_at: string | null;
  installment_count: number;
  created_at: string;
  updated_at: string;
  profile?: Profile;
}

export interface AdvanceInstallment {
  id: string;
  advance_id: string;
  user_id: string;
  installment_number: number;
  amount: number;
  due_date: string;
  salary_record_id: string | null;
  status: 'pending' | 'deducted';
  is_paid: boolean;
  paid_by: string | null;
  paid_at: string | null;
  paid_undo_by: string | null;
  paid_undo_at: string | null;
  deducted_at: string | null;
  created_at: string;
}

export interface Loan {
  id: string;
  user_id: string;
  principal: number;
  interest_rate: number;
  installment_count: number;
  installment_amount: number;
  total_payable: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'active' | 'paid' | 'closed' | 'rejected';
  approved_by: string | null;
  approved_at: string | null;
  start_date: string;
  created_at: string;
  updated_at: string;
  profile?: Profile;
}

export interface LoanInstallment {
  id: string;
  loan_id: string;
  user_id: string;
  installment_number: number;
  amount: number;
  due_date: string;
  salary_record_id: string | null;
  status: 'pending' | 'deducted';
  is_paid: boolean;
  paid_by: string | null;
  paid_at: string | null;
  paid_undo_by: string | null;
  paid_undo_at: string | null;
  deducted_at: string | null;
  created_at: string;
}

// ---- Stock ----

export type ProductType = 'parent' | 'variant' | 'plain';
export type ProductStatus = 'active' | 'inactive' | 'discontinued';
export type LotType = 'old' | 'new';
export type MovementType = 'receive' | 'withdraw' | 'transfer' | 'adjust' | 'return';
export type WithdrawType =
  // ส่งด่วน (express shipping — not partner billing)
  | 'express_spx' | 'express_food'
  // ขายรอวางบิล (partner credit billing — dynamically linked to partners)
  | 'credit_partner'
  // ขายบัดดี้รอวางบิล (Buddy credit — deducts stock immediately, creates partner bill)
  | 'buddy_credit'
  // ขายราคาทุน (cost price — dynamically linked to cost partners)
  | 'cost_partner'
  // ขายราคาปกติ
  | 'storefront' | 'online_tiktok' | 'online_shopee' | 'online_lazada' | 'online_line'
  // เบิกออกเพื่อโอนไปยังสาขาอื่น
  | 'transfer_to_branch'
  // ไม่มีมูลค่า / ยอดเป็น 0
  | 'adjust' | 'claim' | 'refill_storefront' | 'pook' | 'freebie';

export type ReceiveType =
  // รับเข้าราคาทุน
  | 'supplier' | 'supplier_credit'
  // รับเข้าไม่มีมูลค่า / ยอดเป็น 0
  | 'adjust' | 'audit_adjust' | 'claim_return' | 'transfer_from_storefront' | 'transfer_from_branch' | 'promo_return' | 'customer_return' | 'pook_return' | 'cancel_order' | 'freebie_receive';

export interface ChannelType {
  id: string;
  label: string;
  import_labels: string[];
  movement_direction: 'withdraw' | 'receive';
  should_deduct_stock: boolean;
  is_partner_bill: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  image_url: string | null;
  product_type: ProductType;
  parent_id: string | null;
  status: ProductStatus;
  inactive_reason: string | null;
  size: string | null;
  base_unit: string;
  min_stock_alert: number;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  variants?: ProductVariant[];
  lots?: Lot[];
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price: number;
  cost_price: number;
  image_url: string | null;
  unit: string;
  unit_multiplier: number;
  is_active: boolean;
  inactive_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface Lot {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  branch_id: string | null;
  lot_number: string | null;
  lot_type: LotType;
  cost_price: number;
  sell_price: number;
  quantity: number;
  expiry_date: string | null;
  price_storefront: number;
  price_tiktok: number;
  price_shopee: number;
  price_lazada: number;
  price_line: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StockMovement {
  id: string;
  product_id: string;
  variant_id: string | null;
  lot_id: string | null;
  branch_id: string;
  from_branch_id: string | null;
  to_branch_id: string | null;
  movement_type: MovementType;
  quantity: number;
  unit_cost: number | null;
  reason: string | null;
  reference_type: string | null;
  reference_id: string | null;
  withdraw_type: WithdrawType | null;
  partner_id: string | null;
  unit_price: number;
  discount_type: 'percent' | 'fixed' | null;
  discount_value: number;
  total_amount: number;
  adjusts_stock: boolean;
  created_by: string | null;
  created_at: string;
}

// ---- CS Pending Bills ----

export interface CSPendingBill {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  platform: string | null;
  branch_id: string | null;
  stock_movement_id: string | null;
  status: 'pending' | 'billed' | 'cancelled';
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Sales ----

export interface SalesRecord {
  id: string;
  branch_id: string;
  date: string;
  total_amount: number;
  bill_count: number;
  amount_storefront: number;
  amount_line_branch: number;
  amount_line_oa: number;
  target_amount: number;
  is_closed: boolean;
  note: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalesTarget {
  id: string;
  branch_id: string;
  target_type: 'daily' | 'monthly';
  target_date: string;
  amount: number;
  created_at: string;
  updated_at: string;
}

export interface ReturnRecord {
  id: string;
  product_id: string | null;
  branch_id: string;
  amount: number;
  quantity: number;
  reason: string | null;
  restore_stock: boolean;
  status: 'pending' | 'processed' | 'rejected';
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalesIssue {
  id: string;
  branch_id: string;
  title: string;
  description: string | null;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_progress' | 'resolved' | 'escalated';
  assigned_to: string | null;
  created_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Purchasing ----

export interface Supplier {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  branch_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PurchaseRequest {
  id: string;
  pr_number: string;
  supplier_id: string | null;
  branch_id: string;
  expected_date: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'closed';
  total_amount: number;
  note: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PurchaseRequestItem {
  id: string;
  purchase_request_id: string;
  product_id: string | null;
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  created_at: string;
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  source_pr_id: string | null;
  supplier_id: string | null;
  supplier_name?: string | null;
  branch_id: string;
  branch_name?: string | null;
  expected_date: string | null;
  status: 'pending' | 'sent' | 'partial' | 'received' | 'cancelled';
  total_amount: number;
  shipping_cost: number;
  service_fee: number;
  discount_amount: number;
  other_cost: number;
  vat_amount: number;
  invoice_number: string | null;
  delivery_note_number: string | null;
  bill_image_url: string | null;
  payment_method: string | null;
  payment_status: 'unpaid' | 'partial' | 'paid' | 'overdue';
  paid_amount: number;
  payment_due_date: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  items?: PurchaseOrderItem[];
}

export interface PurchaseOrderItem {
  id: string;
  purchase_order_id: string;
  product_id: string | null;
  name: string;
  quantity: number;
  received_quantity: number;
  unit_price: number;
  discount: number;
  unit: string | null;
  subtotal: number;
  created_at: string;
}

// ---- Online ----

export type OnlinePlatform = 'tiktok' | 'shopee' | 'lazada' | 'line';
export type OnlineOrderStatus = 'pending' | 'to_ship' | 'shipped' | 'completed' | 'cancelled' | 'returned';

export interface OnlineCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  platform: OnlinePlatform | 'other' | null;
  platform_username: string | null;
  address: string | null;
  notes: string | null;
  branch_id: string | null;
  total_spent: number;
  order_count: number;
  created_at: string;
  updated_at: string;
}

export interface OnlineOrder {
  id: string;
  order_number: string;
  customer_id: string | null;
  platform: OnlinePlatform;
  branch_id: string;
  status: OnlineOrderStatus;
  subtotal: number;
  discount: number;
  shipping_cost: number;
  platform_fee: number;
  total_amount: number;
  net_profit: number;
  tracking_number: string | null;
  shipping_provider: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  items?: OnlineOrderItem[];
  customer?: OnlineCustomer | null;
}

export interface OnlineOrderItem {
  id: string;
  online_order_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  discount: number;
  subtotal: number;
  created_at: string;
}

// ---- Marketing ----

export type DiscountType = 'percent' | 'fixed';

export interface Promotion {
  id: string;
  name: string;
  code: string | null;
  discount_type: DiscountType;
  discount_value: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  usage_count: number;
  usage_limit: number | null;
  revenue_generated: number;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export type CampaignStatus = 'active' | 'paused' | 'ended' | 'cancelled';

export interface Campaign {
  id: string;
  name: string;
  platform: string | null;
  budget: number;
  spend: number;
  revenue: number;
  start_date: string;
  end_date: string | null;
  status: CampaignStatus;
  branch_id: string | null;
  note: string | null;
  content_detail: string | null;
  response_result: string | null;
  created_at: string;
  updated_at: string;
}

export type ContentType = 'video' | 'image' | 'live' | 'story' | 'reel' | 'post' | 'other';
export type ContentPlanStatus = 'planned' | 'in_progress' | 'published' | 'cancelled';

export interface ContentPlan {
  id: string;
  title: string;
  platform: string | null;
  content_type: ContentType;
  publish_date: string;
  status: ContentPlanStatus;
  note: string | null;
  branch_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Customer Service ----

export type CSReturnStatus = 'pending' | 'reviewing' | 'approved' | 'refunded' | 'rejected';
export type CSClaimStatus = 'open' | 'in_progress' | 'resolved' | 'rejected';
export type CSComplaintStatus = 'open' | 'resolved' | 'escalated';
export type CSFollowupStatus = 'pending' | 'done' | 'skipped';
export type CSReviewStatus = 'new' | 'responded' | 'ignored';

export interface CSReturn {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  platform: string | null;
  product_id: string | null;
  product_name: string | null;
  amount: number;
  quantity: number;
  reason: string | null;
  status: CSReturnStatus;
  branch_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CSClaim {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  platform: string | null;
  product_id: string | null;
  product_name: string | null;
  description: string | null;
  status: CSClaimStatus;
  branch_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CSComplaint {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  customer_id: string | null;
  severity: 'low' | 'medium' | 'high';
  description: string | null;
  is_escalated: boolean;
  status: CSComplaintStatus;
  branch_id: string;
  created_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface CSFollowup {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  followup_date: string;
  note: string | null;
  status: CSFollowupStatus;
  branch_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CSReview {
  id: string;
  customer_name: string | null;
  platform: string | null;
  rating: number;
  comment: string | null;
  is_negative: boolean;
  status: CSReviewStatus;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Partner {
  id: string;
  name: string;
  is_credit_partner: boolean;
  is_cost_partner: boolean;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartnerBill {
  id: string;
  partner: 'buddy' | 'nike' | 'other';
  partner_id: string | null;
  product_id: string | null;
  product_name: string | null;
  product_sku: string | null;
  product_image_url: string | null;
  lot_label: 'old' | 'new' | null;
  quantity: number;
  unit_price: number;
  total_amount: number;
  branch_id: string | null;
  is_billed: boolean;
  bill_status: 'unpaid' | 'in_progress' | 'paid';
  billed_at: string | null;
  withdraw_type: string | null;
  discount_type: 'percent' | 'fixed' | null;
  discount_value: number;
  stock_movement_id: string | null;
  created_at: string;
  updated_at: string;
  partner?: Partner | null;
}

// ---- Store Evaluation ----

export type StoreBrand = 'buddy' | 'allabout' | 'other';

export interface EvaluatedStore {
  id: string;
  name: string;
  brand: StoreBrand;
  platform: string;
  is_active: boolean;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export type EvalSection = 'health' | 'recommended';
export type EvalComparison = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';
export type RecommendedStoreStatus = 'not_recommended' | 'pending' | 'recommended';

export interface EvaluationCriterion {
  id: string;
  platform: string;
  criterion_name: string;
  description: string | null;
  max_score: number;
  pass_threshold: number;
  sort_order: number;
  is_active: boolean;
  section: EvalSection | null;
  main_topic: string | null;
  target_value: string | null;
  target_numeric: number | null;
  comparison: EvalComparison | null;
  is_sub_item: boolean;
  unit: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvaluationResultItem {
  criterion_id: string;
  criterion_name: string;
  target_value: string;
  current_value: string;
  is_passed: boolean;
  section: EvalSection;
  is_sub_item: boolean;
  main_topic: string | null;
  improvement_note?: string;
}

export interface StoreEvaluation {
  id: string;
  store_id: string;
  brand: string;
  platform: string;
  evaluation_date: string;
  results: EvaluationResultItem[];
  total_score: number;
  max_total: number;
  pass_rate: number;
  is_passed: boolean;
  recommended_store_status: RecommendedStoreStatus | null;
  note: string | null;
  branch_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Platform Settings ----

export interface PlatformSetting {
  id: string;
  platform: string;
  margin_percent: number;
  fee_percent: number;
  low_cost_threshold: number;
  low_cost_margin_percent: number;
  low_cost_fee_percent: number;
  is_connected: boolean;
  created_at: string;
  updated_at: string;
}

// ---- Data Tables ----

export type ColumnType = 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'formula' | 'person';

export interface DataTable {
  id: string;
  name: string;
  description: string | null;
  branch_id: string | null;
  created_by: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TableColumn {
  id: string;
  table_id: string;
  name: string;
  column_type: ColumnType;
  options: string[];
  formula: string | null;
  width: number;
  sort_order: number;
  is_frozen: boolean;
  created_at: string;
  updated_at: string;
}

export interface TableRow {
  id: string;
  table_id: string;
  cells: Record<string, unknown>;
  sort_order: number;
  row_color: string | null;
  is_frozen: boolean;
  created_at: string;
  updated_at: string;
}

// ---- Product Images ----

export interface ProductImage {
  id: string;
  product_id: string;
  variant_id: string | null;
  lot_id: string | null;
  sort_order: number;
  url: string;
  created_at: string;
}
