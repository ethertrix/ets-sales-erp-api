import {
  pgTable,
  serial,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  jsonb,
  pgEnum,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', [
  'admin',
  'sales_manager',
  'finance',
  'viewer',
]);

export const billingCycleEnum = pgEnum('billing_cycle', [
  'monthly',
  'quarterly',
  'annual',
]);

export const customerStatusEnum = pgEnum('customer_status', [
  'lead',
  'active',
  'churned',
]);

export const salesStageEnum = pgEnum('sales_stage', [
  'lead',
  'quote',
  'negotiation',
  'confirmed',
  'cancelled',
]);

export const paymentStatusEnum = pgEnum('payment_status', [
  'unpaid',
  'partial',
  'paid',
  'refunded',
]);

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'active',
  'trialing',
  'past_due',
  'cancelled',
  'expired',
]);

export const invoiceStatusEnum = pgEnum('invoice_status', [
  'draft',
  'issued',
  'partial',
  'paid',
  'overdue',
  'void',
]);

export const paymentMethodEnum = pgEnum('payment_method', [
  'upi',
  'card',
  'netbanking',
  'bank_transfer',
  'wallet',
]);

export const transactionStatusEnum = pgEnum('transaction_status', [
  'pending',
  'completed',
  'failed',
  'refunded',
]);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: userRoleEnum('role').notNull().default('sales_manager'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  category: text('category').notNull(),
  parentCategory: text('parent_category').notNull().default('Web Application'),
  subCategory: text('sub_category').notNull().default('Business ERP'),
  platformTags: jsonb('platform_tags').$type<string[]>().notNull().default(['Web Application']),
  thumbnailUrl: text('thumbnail_url'),
  shortFocus: text('short_focus').notNull(),
  description: text('description').notNull(),
  modules: jsonb('modules').$type<string[]>().notNull().default([]),
  iconName: text('icon_name').notNull().default('Layers'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productPlans = pgTable('product_plans', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  monthlyPrice: numeric('monthly_price', { precision: 12, scale: 2 }).notNull(),
  quarterlyPrice: numeric('quarterly_price', { precision: 12, scale: 2 }).notNull(),
  annualPrice: numeric('annual_price', { precision: 12, scale: 2 }).notNull(),
  setupFee: numeric('setup_fee', { precision: 12, scale: 2 }).notNull().default('0.00'),
  maxUsers: integer('max_users').notNull().default(5),
  maxBranches: integer('max_branches').notNull().default(1),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  demoUrl: text('demo_url'),
  demoVideoUrl: text('demo_video_url'),
  liveProjects: jsonb('live_projects')
    .$type<Array<{ title: string; url: string; client?: string }>>()
    .notNull()
    .default([]),
  isPopular: boolean('is_popular').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull(),
  contactName: text('contact_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  gstin: text('gstin'),
  billingAddress: text('billing_address').notNull(),
  city: text('city').notNull(),
  state: text('state').notNull(),
  country: text('country').notNull().default('India'),
  industry: text('industry').notNull(),
  status: customerStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const salesOrders = pgTable('sales_orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  salesRepId: integer('sales_rep_id')
    .references(() => users.id, { onDelete: 'set null' }),
  stage: salesStageEnum('stage').notNull().default('quote'),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 })
    .notNull()
    .default('18.00'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull(),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  paymentStatus: paymentStatusEnum('payment_status').notNull().default('unpaid'),
  notes: text('notes'),
  validUntil: timestamp('valid_until'),
  closedAt: timestamp('closed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const salesOrderItems = pgTable('sales_order_items', {
  id: serial('id').primaryKey(),
  salesOrderId: integer('sales_order_id')
    .references(() => salesOrders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  planId: integer('plan_id')
    .references(() => productPlans.id, { onDelete: 'restrict' })
    .notNull(),
  billingCycle: billingCycleEnum('billing_cycle').notNull().default('annual'),
  quantity: integer('quantity').notNull().default(1),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  setupFee: numeric('setup_fee', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  subscriptionNumber: text('subscription_number').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  planId: integer('plan_id')
    .references(() => productPlans.id, { onDelete: 'restrict' })
    .notNull(),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id, {
    onDelete: 'set null',
  }),
  billingCycle: billingCycleEnum('billing_cycle').notNull().default('annual'),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  seats: integer('seats').notNull().default(1),
  status: subscriptionStatusEnum('status').notNull().default('active'),
  startDate: timestamp('start_date').defaultNow().notNull(),
  currentPeriodEnd: timestamp('current_period_end').notNull(),
  autoRenew: boolean('auto_renew').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  salesOrderId: integer('sales_order_id')
    .references(() => salesOrders.id, { onDelete: 'restrict' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  issueDate: timestamp('issue_date').defaultNow().notNull(),
  dueDate: timestamp('due_date').notNull(),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull(),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  status: invoiceStatusEnum('status').notNull().default('issued'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  paymentNumber: text('payment_number').notNull().unique(),
  invoiceId: integer('invoice_id')
    .references(() => invoices.id, { onDelete: 'restrict' })
    .notNull(),
  salesOrderId: integer('sales_order_id')
    .references(() => salesOrders.id, { onDelete: 'restrict' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  method: paymentMethodEnum('method').notNull(),
  gatewayRef: text('gateway_ref').notNull(),
  status: transactionStatusEnum('status').notNull().default('completed'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  recordedById: integer('recorded_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const salesPersonStatusEnum = pgEnum('sales_person_status', [
  'active',
  'on_leave',
  'inactive',
]);

export const trainingStatusEnum = pgEnum('training_status', [
  'assigned',
  'in_training',
  'demo_certified',
  'expert',
]);

export const assignmentStatusEnum = pgEnum('assignment_status', [
  'assigned',
  'in_progress',
  'completed',
]);

export const visitOutcomeEnum = pgEnum('visit_outcome', [
  'scheduled',
  'demo_done',
  'follow_up',
  'converted',
  'not_interested',
]);

export const salesPersons = pgTable('sales_persons', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  employeeCode: text('employee_code').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull(),
  territory: text('territory').notNull(),
  dailyTargetAmount: numeric('daily_target_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('25000.00'),
  commissionRate: numeric('commission_rate', { precision: 5, scale: 2 })
    .notNull()
    .default('5.00'),
  status: salesPersonStatusEnum('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const salesPersonProductTraining = pgTable('sales_person_product_training', {
  id: serial('id').primaryKey(),
  salesPersonId: integer('sales_person_id')
    .references(() => salesPersons.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  trainingStatus: trainingStatusEnum('training_status')
    .notNull()
    .default('assigned'),
  demoScore: integer('demo_score').notNull().default(0),
  certifiedAt: timestamp('certified_at'),
  notes: text('notes'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dailySalesAssignments = pgTable('daily_sales_assignments', {
  id: serial('id').primaryKey(),
  assignmentDate: text('assignment_date').notNull(), // YYYY-MM-DD
  salesPersonId: integer('sales_person_id')
    .references(() => salesPersons.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  customerId: integer('customer_id').references(() => customers.id, {
    onDelete: 'set null',
  }),
  targetVisits: integer('target_visits').notNull().default(5),
  targetDemos: integer('target_demos').notNull().default(3),
  targetConversions: integer('target_conversions').notNull().default(1),
  status: assignmentStatusEnum('status').notNull().default('assigned'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const fieldVisits = pgTable('field_visits', {
  id: serial('id').primaryKey(),
  visitNumber: text('visit_number').notNull().unique(),
  assignmentId: integer('assignment_id').references(
    () => dailySalesAssignments.id,
    { onDelete: 'set null' }
  ),
  salesPersonId: integer('sales_person_id')
    .references(() => salesPersons.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  customerId: integer('customer_id').references(() => customers.id, {
    onDelete: 'set null',
  }),
  prospectName: text('prospect_name').notNull(),
  prospectCompany: text('prospect_company').notNull(),
  prospectPhone: text('prospect_phone').notNull(),
  location: text('location').notNull(),
  visitDate: text('visit_date').notNull(), // YYYY-MM-DD
  demoGiven: boolean('demo_given').notNull().default(false),
  outcome: visitOutcomeEnum('outcome').notNull().default('demo_done'),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id, {
    onDelete: 'set null',
  }),
  dealValue: numeric('deal_value', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  commissionEarned: numeric('commission_earned', { precision: 12, scale: 2 })
    .notNull()
    .default('0.00'),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  id: serial('id').primaryKey(),
  role: userRoleEnum('role').notNull(),
  moduleKey: text('module_key').notNull(),
  moduleLabel: text('module_label').notNull(),
  canView: boolean('can_view').notNull().default(false),
  canCreate: boolean('can_create').notNull().default(false),
  canEdit: boolean('can_edit').notNull().default(false),
  canDelete: boolean('can_delete').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Support & Customer Care
export const supportAgents = pgTable('support_agents', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull(),
  department: text('department').notNull().default('Customer Care'),
  specialization: text('specialization').notNull().default('All ERP Products'),
  status: text('status').notNull().default('active'), // active | busy | offline
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  ticketNumber: text('ticket_number').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  assignedAgentId: integer('assigned_agent_id').references(() => supportAgents.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('complaint'), // complaint | bug | billing | onboarding | feature_request
  priority: text('priority').notNull().default('medium'), // low | medium | high | critical
  status: text('status').notNull().default('open'), // open | in_progress | waiting_customer | resolved | closed
  resolutionNotes: text('resolution_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Complete CRM Module
export const crmLeads = pgTable('crm_leads', {
  id: serial('id').primaryKey(),
  leadNumber: text('lead_number').notNull().unique(),
  name: text('name').notNull(),
  company: text('company').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  source: text('source').notNull().default('website'), // website | referral | field_visit | campaign | cold_call
  interestedProductId: integer('interested_product_id').references(() => products.id, { onDelete: 'set null' }),
  estimatedValue: numeric('estimated_value', { precision: 12, scale: 2 }).notNull().default('0.00'),
  stage: text('stage').notNull().default('new'), // new | contacted | qualified | proposal | won | lost
  assignedToId: integer('assigned_to_id').references(() => salesPersons.id, { onDelete: 'set null' }),
  nextFollowUp: text('next_follow_up'),
  notes: text('notes'),
  convertedCustomerId: integer('converted_customer_id').references(() => customers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const crmActivities = pgTable('crm_activities', {
  id: serial('id').primaryKey(),
  leadId: integer('lead_id')
    .references(() => crmLeads.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull().default('call'), // call | email | meeting | demo | note
  summary: text('summary').notNull(),
  activityDate: text('activity_date').notNull(),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// HR & Employer Management
export const erpRoles = pgTable('erp_roles', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrDepartments = pgTable('hr_departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull().unique(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrDesignations = pgTable('hr_designations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  departmentId: integer('department_id').references(() => hrDepartments.id, { onDelete: 'set null' }),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull(),
  department: text('department').notNull(),
  designation: text('designation').notNull(),
  employmentType: text('employment_type').notNull().default('full_time'), // full_time | part_time | contract
  contractCompany: text('contract_company'),
  joinDate: text('join_date').notNull(),
  baseSalary: numeric('base_salary', { precision: 12, scale: 2 }).notNull().default('30000.00'),
  hraAllowance: numeric('hra_allowance', { precision: 12, scale: 2 }).notNull().default('10000.00'),
  otherAllowance: numeric('other_allowance', { precision: 12, scale: 2 }).notNull().default('5000.00'),
  bankAccount: text('bank_account'),
  panNumber: text('pan_number'),
  status: text('status').notNull().default('active'), // active | on_leave | terminated
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrAttendance = pgTable('hr_attendance', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  attendanceDate: text('attendance_date').notNull(),
  checkIn: text('check_in').notNull().default('09:30'),
  checkOut: text('check_out').notNull().default('18:30'),
  status: text('status').notNull().default('present'), // present | absent | half_day | wfh | leave
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrLeaves = pgTable('hr_leaves', {
  id: serial('id').primaryKey(),
  leaveNumber: text('leave_number').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  leaveType: text('leave_type').notNull().default('casual'), // casual | sick | earned | unpaid
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  days: integer('days').notNull().default(1),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrIncentives = pgTable('hr_incentives', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull().default('performance_bonus'), // sales_bonus | performance_bonus | festival_bonus | referral | overtime
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  awardMonth: text('award_month').notNull(), // YYYY-MM
  status: text('status').notNull().default('approved'), // pending | approved | paid
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrPerformanceReviews = pgTable('hr_performance_reviews', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  reviewPeriod: text('review_period').notNull(), // e.g. Q4 2026
  reviewerName: text('reviewer_name').notNull(),
  kpiScore: integer('kpi_score').notNull().default(80),
  rating: integer('rating').notNull().default(4), // 1 to 5
  goalsMet: text('goals_met').notNull(),
  feedback: text('feedback'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrPayroll = pgTable('hr_payroll', {
  id: serial('id').primaryKey(),
  payrollNumber: text('payroll_number').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  payMonth: text('pay_month').notNull(), // YYYY-MM
  basicSalary: numeric('basic_salary', { precision: 12, scale: 2 }).notNull(),
  allowances: numeric('allowances', { precision: 12, scale: 2 }).notNull(),
  incentivesAmount: numeric('incentives_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  deductions: numeric('deductions', { precision: 12, scale: 2 }).notNull().default('0.00'),
  netSalary: numeric('net_salary', { precision: 12, scale: 2 }).notNull(),
  presentDays: integer('present_days').notNull().default(22),
  status: text('status').notNull().default('draft'), // draft | processed | paid
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employeeRoles = pgTable('employee_roles', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  roleId: integer('role_id')
    .references(() => erpRoles.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customerTempLogins = pgTable('customer_temp_logins', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  contactName: text('contact_name').notNull(),
  companyName: text('company_name').notNull(),
  email: text('email').notNull(),
  accessCode: text('access_code').notNull().unique(),
  interestedProductIds: jsonb('interested_product_ids').$type<number[]>().notNull().default([]),
  approvalStatus: text('approval_status').notNull().default('pending_approval'), // pending_approval | approved | rejected
  approvedById: integer('approved_by_id').references(() => users.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at'),
  durationHours: integer('duration_hours').notNull().default(24),
  expiresAt: timestamp('expires_at'),
  isRevoked: boolean('is_revoked').notNull().default(false),
  createdById: integer('created_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customerAccounts = pgTable('customer_accounts', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productInquiries = pgTable('product_inquiries', {
  id: serial('id').primaryKey(),
  inquiryNumber: text('inquiry_number').notNull().unique(),
  senderName: text('sender_name').notNull(),
  senderEmail: text('sender_email').notNull(),
  senderPhone: text('sender_phone').notNull(),
  companyName: text('company_name').notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  planId: integer('plan_id').references(() => productPlans.id, { onDelete: 'set null' }),
  targetTeam: text('target_team').notNull().default('sales'), // admin | sales | customer_care
  message: text('message').notNull(),
  source: text('source').notNull().default('open_showcase'), // open_showcase | temp_portal
  status: text('status').notNull().default('new'), // new | assigned | responded | converted
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const demoRequests = pgTable('demo_requests', {
  id: serial('id').primaryKey(),
  requestNumber: text('request_number').notNull().unique(),
  requesterName: text('requester_name').notNull(),
  requesterEmail: text('requester_email').notNull(),
  requesterPhone: text('requester_phone').notNull(),
  companyName: text('company_name').notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  planId: integer('plan_id').references(() => productPlans.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  sharedDemoUrl: text('shared_demo_url'),
  accessExpiresAt: timestamp('access_expires_at'),
  adminNotes: text('admin_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 1. Sales Report - Customer Feedback
export const salesCustomerFeedback = pgTable('sales_customer_feedback', {
  id: serial('id').primaryKey(),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id, { onDelete: 'set null' }),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  salesPersonId: integer('sales_person_id').references(() => salesPersons.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  rating: integer('rating').notNull().default(5),
  sentiment: text('sentiment').notNull().default('positive'), // positive | neutral | negative
  feedbackText: text('feedback_text').notNull(),
  followUpRequired: boolean('follow_up_required').notNull().default(false),
  recordedBy: text('recorded_by').notNull().default('Sales Team'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Telecalling & Prospective Call Follow-Ups
export const telecallingCalls = pgTable('telecalling_calls', {
  id: serial('id').primaryKey(),
  callNumber: text('call_number').notNull().unique(),
  prospectName: text('prospect_name').notNull(),
  companyName: text('company_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  assignedToId: integer('assigned_to_id').references(() => salesPersons.id, { onDelete: 'set null' }),
  telecallerName: text('telecaller_name').notNull().default('Priya Nair'),
  callStatus: text('call_status').notNull().default('new'), // new | called | prospective | follow_up_scheduled | callback_requested | converted | not_interested | no_answer
  isProspective: boolean('is_prospective').notNull().default(false),
  priority: text('priority').notNull().default('medium'), // low | medium | high | hot
  lastCallDate: text('last_call_date'),
  nextFollowUpDate: text('next_follow_up_date'),
  nextFollowUpTime: text('next_follow_up_time'),
  callDurationSec: integer('call_duration_sec').notNull().default(0),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telecallingLogs = pgTable('telecalling_logs', {
  id: serial('id').primaryKey(),
  callId: integer('call_id')
    .references(() => telecallingCalls.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull(),
  outcomeNotes: text('outcome_notes').notNull(),
  followUpDate: text('follow_up_date'),
  loggedBy: text('logged_by').notNull().default('Telecaller'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Incentive Auto-Calculation Rule Engine
export const incentiveRules = pgTable('incentive_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  ruleType: text('rule_type').notNull().default('tiered_slab'), // percentage_of_sales | flat_bonus | tiered_slab
  minTargetPercent: numeric('min_target_percent', { precision: 6, scale: 2 }).notNull().default('100.00'),
  maxTargetPercent: numeric('max_target_percent', { precision: 6, scale: 2 }),
  minSalesAmount: numeric('min_sales_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  incentivePercent: numeric('incentive_percent', { precision: 5, scale: 2 }).notNull().default('5.00'),
  flatBonusAmount: numeric('flat_bonus_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  appliesToRole: text('applies_to_role').notNull().default('sales_rep'), // sales_rep | telecaller | all
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. WhatsApp Notifications Log & Event Engine
export const whatsappNotifications = pgTable('whatsapp_notifications', {
  id: serial('id').primaryKey(),
  eventType: text('event_type').notNull(), // payment_made | sales_completed | target_achieved | incentive_calculated | telecall_followup | task_reassigned | complaint_raised | complaint_resolved | manual_alert
  recipientRole: text('recipient_role').notNull(), // customer | sales | telecaller | admin | support
  recipientName: text('recipient_name').notNull(),
  recipientPhone: text('recipient_phone').notNull(),
  message: text('message').notNull(),
  channel: text('channel').notNull().default('sandbox_log'), // meta_cloud_api | webhook | sandbox_log
  status: text('status').notNull().default('sent'), // sent | queued | failed
  referenceCode: text('reference_code'),
  providerResponse: text('provider_response'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Complaints Module (Available to all roles except Super Admin)
export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  complaintNumber: text('complaint_number').notNull().unique(),
  raiserType: text('raiser_type').notNull().default('staff'), // staff | customer
  raiserUserId: integer('raiser_user_id').references(() => users.id, { onDelete: 'set null' }),
  raiserCustomerId: integer('raiser_customer_id').references(() => customers.id, { onDelete: 'set null' }),
  raiserName: text('raiser_name').notNull(),
  raiserRole: text('raiser_role').notNull(),
  raiserPhone: text('raiser_phone'),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('product_issue'), // product_issue | billing | hr_payroll | sales_ops | telecalling | service_delay | other
  priority: text('priority').notNull().default('medium'), // low | medium | high | critical
  status: text('status').notNull().default('open'), // open | investigating | resolved | closed
  resolutionNotes: text('resolution_notes'),
  resolvedBy: text('resolved_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
