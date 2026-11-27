import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { count } from 'drizzle-orm';
import { db, pool } from './index.js';
import {
  users,
  products,
  productPlans,
  customers,
  salesOrders,
  salesOrderItems,
  subscriptions,
  invoices,
  payments,
  salesPersons,
  salesPersonProductTraining,
  dailySalesAssignments,
  fieldVisits,
} from './schema.js';

interface ProductSeed {
  code: string;
  name: string;
  slug: string;
  category: string;
  shortFocus: string;
  description: string;
  iconName: string;
  modules: string[];
  baseMonthly: number;
  plans: Array<{
    name: string;
    multiplier: number;
    setupFee: number;
    maxUsers: number;
    maxBranches: number;
    description: string;
    features: string[];
    isPopular?: boolean;
  }>;
}

const PRODUCT_CATALOG: ProductSeed[] = [
  {
    code: 'ERP-01',
    name: 'Coaching Centre ERP',
    slug: 'coaching-centre-erp',
    category: 'Education',
    shortFocus: 'Education',
    description:
      'Complete batch scheduling, student attendance, fee installments, test series analytics, and parent portal for coaching institutes.',
    iconName: 'GraduationCap',
    modules: ['Batch & Timetable', 'Fee & Installments', 'Online Test Series', 'Student Attendance', 'Parent App'],
    baseMonthly: 2499,
    plans: [
      {
        name: 'Starter Institute',
        multiplier: 1,
        setupFee: 2500,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Up to 250 active students with fee receipts & attendance.',
        features: ['Up to 250 Students', 'SMS & WhatsApp Fee Reminders', 'Batch Attendance', 'Basic Reports'],
      },
      {
        name: 'Growth Academy',
        multiplier: 2,
        setupFee: 5000,
        maxUsers: 15,
        maxBranches: 3,
        description: 'Multi-batch institutes with online tests & parent portal.',
        features: ['Up to 1,200 Students', 'Online Test & OMR', 'Parent Mobile Portal', 'Lead & Enquiry CRM'],
        isPopular: true,
      },
      {
        name: 'Enterprise Network',
        multiplier: 3.8,
        setupFee: 12000,
        maxUsers: 60,
        maxBranches: 15,
        description: 'Multi-city coaching chains with franchise billing & BI.',
        features: ['Unlimited Students', 'Franchise Royalty Module', 'Custom Branded App', 'Dedicated SLA'],
      },
    ],
  },
  {
    code: 'ERP-02',
    name: 'Spa & Salon ERP',
    slug: 'spa-salon-erp',
    category: 'Wellness & Beauty',
    shortFocus: 'Appointments and memberships',
    description:
      'Smart chair/therapist booking, membership & package balances, commission payroll, and retail POS for spas and salons.',
    iconName: 'Sparkles',
    modules: ['Appointment Calendar', 'Membership & Packages', 'Staff Commissions', 'Retail POS', 'WhatsApp Reminders'],
    baseMonthly: 1999,
    plans: [
      {
        name: 'Studio Lite',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 4,
        maxBranches: 1,
        description: 'Single-outlet appointment booking & quick billing.',
        features: ['4 Staff Calendars', 'Service & Retail POS', 'Automated Reminders', 'GST Invoicing'],
      },
      {
        name: 'Salon Pro',
        multiplier: 1.9,
        setupFee: 3500,
        maxUsers: 12,
        maxBranches: 3,
        description: 'Memberships, prepaid wallets, and staff commission engine.',
        features: ['Prepaid Memberships', 'Staff Commission Tiers', 'Inventory Consumption', 'Loyalty Points'],
        isPopular: true,
      },
      {
        name: 'Chain Enterprise',
        multiplier: 3.5,
        setupFee: 9000,
        maxUsers: 50,
        maxBranches: 20,
        description: 'Centralized multi-branch memberships & franchise analytics.',
        features: ['Cross-Branch Redemption', 'Central Inventory Warehouse', 'Executive BI', 'API Webhooks'],
      },
    ],
  },
  {
    code: 'ERP-03',
    name: 'Construction ERP',
    slug: 'construction-erp',
    category: 'Real Estate & Infra',
    shortFocus: 'Project operations',
    description:
      'BOQ & estimation, site material indents, subcontractor RA billing, equipment tracking, and DPR reporting for builders.',
    iconName: 'HardHat',
    modules: ['BOQ & Estimation', 'Site Material Indent', 'Subcontractor Billing', 'Daily Progress Report', 'Asset Tracking'],
    baseMonthly: 4999,
    plans: [
      {
        name: 'Site Essential',
        multiplier: 1,
        setupFee: 7500,
        maxUsers: 8,
        maxBranches: 2,
        description: 'For contractors managing up to 3 active project sites.',
        features: ['3 Active Sites', 'Material Request & PO', 'Daily Progress Reports', 'Expense Ledger'],
      },
      {
        name: 'Builder Growth',
        multiplier: 2.2,
        setupFee: 15000,
        maxUsers: 25,
        maxBranches: 10,
        description: 'BOQ variance, RA bills, and multi-site store transfers.',
        features: ['12 Active Sites', 'BOQ vs Actual Variance', 'Subcontractor RA Billing', 'Machinery Logs'],
        isPopular: true,
      },
      {
        name: 'Infra Enterprise',
        multiplier: 4.2,
        setupFee: 30000,
        maxUsers: 100,
        maxBranches: 50,
        description: 'Full EPC project portfolio, ERP accounting & approval workflows.',
        features: ['Unlimited Sites', 'Multi-Level PO Approvals', 'Tally / SAP Sync', 'Dedicated Cloud'],
      },
    ],
  },
  {
    code: 'ERP-04',
    name: 'Hostel & PG ERP',
    slug: 'hostel-pg-erp',
    category: 'Hospitality & Living',
    shortFocus: 'Rent and occupancy',
    description:
      'Bed-level occupancy tracking, automated monthly rent & electricity billing, KYC onboarding, and complaint ticketing.',
    iconName: 'BedDouble',
    modules: ['Bed & Room Matrix', 'Auto Rent Billing', 'Digital KYC', 'Mess & Meal Plans', 'Resident App'],
    baseMonthly: 1799,
    plans: [
      {
        name: 'PG Starter',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 3,
        maxBranches: 1,
        description: 'Manage up to 100 beds with automated rent reminders.',
        features: ['Up to 100 Beds', 'Auto Rent & Deposit', 'UPI Payment Links', 'Tenant KYC'],
      },
      {
        name: 'Co-Living Pro',
        multiplier: 2.1,
        setupFee: 4000,
        maxUsers: 10,
        maxBranches: 5,
        description: 'Multi-property PG operators with meter billing & mess tracking.',
        features: ['Up to 500 Beds', 'Electricity Sub-Metering', 'Complaint Helpdesk', 'Resident Mobile App'],
        isPopular: true,
      },
      {
        name: 'Hostel Enterprise',
        multiplier: 4,
        setupFee: 10000,
        maxUsers: 40,
        maxBranches: 25,
        description: 'Large student housing networks with biometric & ERP sync.',
        features: ['Unlimited Beds', 'Biometric Gate Sync', 'Owner Payout Reports', 'Custom Integrations'],
      },
    ],
  },
  {
    code: 'ERP-05',
    name: 'Broker CRM',
    slug: 'broker-crm',
    category: 'Real Estate & Finance',
    shortFocus: 'Leads and subscriptions',
    description:
      'Omnichannel lead capture, property/inventory matching, site-visit scheduling, brokerage splits, and subscription renewals.',
    iconName: 'Building2',
    modules: ['Lead Pipeline', 'Property Matching', 'Site Visit Tracker', 'Brokerage Splits', 'WhatsApp Drip'],
    baseMonthly: 1899,
    plans: [
      {
        name: 'Solo & Small Team',
        multiplier: 1,
        setupFee: 1000,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Lead capture & follow-up reminders for small brokerages.',
        features: ['5 Agent Seats', '99acres/MagicBricks Sync', 'Site Visit Calendar', 'Deal Stage Board'],
      },
      {
        name: 'Agency Growth',
        multiplier: 2,
        setupFee: 3000,
        maxUsers: 20,
        maxBranches: 3,
        description: 'Automated lead routing, WhatsApp campaigns & payout tracking.',
        features: ['20 Agent Seats', 'Round-Robin Lead Routing', 'Commission Split Ledger', 'Call Recording Log'],
        isPopular: true,
      },
      {
        name: 'Brokerage Network',
        multiplier: 3.8,
        setupFee: 8000,
        maxUsers: 80,
        maxBranches: 15,
        description: 'Enterprise multi-city brokerage with channel partner portal.',
        features: ['80+ Agent Seats', 'Channel Partner Portal', 'Custom BI Dashboards', 'Dedicated Support'],
      },
    ],
  },
  {
    code: 'ERP-06',
    name: 'Water Can Distribution ERP',
    slug: 'water-can-distribution-erp',
    category: 'Logistics & Delivery',
    shortFocus: 'Recurring orders',
    description:
      'Daily recurring can delivery schedules, empty-jar deposit tracking, delivery boy route app, and monthly consolidated invoicing.',
    iconName: 'Droplets',
    modules: ['Recurring Schedules', 'Empty Jar Ledger', 'Route & Driver App', 'Monthly Billing', 'Prepaid Coupons'],
    baseMonthly: 1499,
    plans: [
      {
        name: 'Plant Starter',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Single depot with up to 3 delivery routes & jar tracking.',
        features: ['Up to 500 Customers', 'Jar Return Balance', 'Driver Delivery App', 'Daily Cash Tally'],
      },
      {
        name: 'Distributor Growth',
        multiplier: 2,
        setupFee: 3500,
        maxUsers: 15,
        maxBranches: 4,
        description: 'Multi-route plants with prepaid wallets & automated monthly bills.',
        features: ['Up to 3,000 Customers', 'Prepaid Wallet & Coupons', 'WhatsApp Auto-Bills', 'Route Optimization'],
        isPopular: true,
      },
      {
        name: 'Enterprise Bottler',
        multiplier: 3.6,
        setupFee: 9000,
        maxUsers: 50,
        maxBranches: 20,
        description: 'Regional water plants with dealer sub-accounts & batch QC.',
        features: ['Unlimited Customers', 'Dealer & Sub-Agent Portal', 'Batch Quality Logs', 'Tally Integration'],
      },
    ],
  },
  {
    code: 'ERP-07',
    name: 'Home Service Management',
    slug: 'home-service-management',
    category: 'Field Services',
    shortFocus: 'Service bookings',
    description:
      'On-demand technician dispatch, slot booking, job checklists, spare-parts billing, and customer rating workflows.',
    iconName: 'Wrench',
    modules: ['Booking Dispatch', 'Technician Mobile App', 'Spare Parts Billing', 'AMC Contracts', 'Customer Ratings'],
    baseMonthly: 2299,
    plans: [
      {
        name: 'Service Desk',
        multiplier: 1,
        setupFee: 2000,
        maxUsers: 6,
        maxBranches: 1,
        description: 'Dispatch up to 10 field technicians with live job status.',
        features: ['10 Field Technicians', 'Slot & Zone Booking', 'Digital Job Card', 'UPI On-Site Pay'],
      },
      {
        name: 'City Operations',
        multiplier: 2.1,
        setupFee: 5000,
        maxUsers: 25,
        maxBranches: 5,
        description: 'Multi-zone dispatch, technician payouts, and AMC reminders.',
        features: ['35 Field Technicians', 'Spare Parts Van Stock', 'Automated AMC Renewal', 'Live GPS Tracking'],
        isPopular: true,
      },
      {
        name: 'National Marketplace',
        multiplier: 4,
        setupFee: 15000,
        maxUsers: 100,
        maxBranches: 25,
        description: 'Multi-city home services platform with partner SLA scoring.',
        features: ['Unlimited Technicians', 'Partner Settlement Engine', 'Customer Booking Widget', 'API Access'],
      },
    ],
  },
  {
    code: 'ERP-08',
    name: 'Restaurant POS',
    slug: 'restaurant-pos',
    category: 'Food & Beverage',
    shortFocus: 'Daily business operations',
    description:
      'Fast touch KOT/billing, table & QR ordering, recipe inventory costing, aggregator sync, and shift closing reports.',
    iconName: 'UtensilsCrossed',
    modules: ['Table & KOT POS', 'QR Menu Ordering', 'Recipe & Wastage', 'Aggregator Sync', 'Day-End Closing'],
    baseMonthly: 1699,
    plans: [
      {
        name: 'Cafe & QSR',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 4,
        maxBranches: 1,
        description: 'High-speed counter billing, KOT printing & GST summary.',
        features: ['1 Outlet POS', 'KOT & Kitchen Display', 'QR Menu', 'Daily Sales Summary'],
      },
      {
        name: 'Dine-In Pro',
        multiplier: 2,
        setupFee: 3500,
        maxUsers: 15,
        maxBranches: 3,
        description: 'Full table management, recipe costing & Swiggy/Zomato sync.',
        features: ['Table Split & Merge', 'Recipe Inventory & BOM', 'Aggregator Order Sync', 'Captain App'],
        isPopular: true,
      },
      {
        name: 'Cloud Kitchen & Chain',
        multiplier: 3.8,
        setupFee: 10000,
        maxUsers: 60,
        maxBranches: 20,
        description: 'Centralized base kitchen, indenting & multi-brand reporting.',
        features: ['Central Base Kitchen', 'Franchise Royalty', 'Multi-Brand Menu Sync', 'Enterprise BI'],
      },
    ],
  },
  {
    code: 'ERP-09',
    name: 'Clinic Management',
    slug: 'clinic-management',
    category: 'Healthcare',
    shortFocus: 'Appointments and records',
    description:
      'Doctor queue management, digital EMR & e-prescriptions, lab order tracking, pharmacy billing, and patient history.',
    iconName: 'Stethoscope',
    modules: ['Doctor Queue & Slots', 'Digital EMR & Rx', 'Lab & Pharmacy POS', 'Patient Portal', 'Follow-up Alerts'],
    baseMonthly: 2499,
    plans: [
      {
        name: 'Single Clinic',
        multiplier: 1,
        setupFee: 2500,
        maxUsers: 5,
        maxBranches: 1,
        description: '1–2 doctors with digital Rx, queue display & billing.',
        features: ['Up to 2 Doctors', 'Digital Prescription', 'Token Queue Screen', 'Patient Visit History'],
      },
      {
        name: 'Polyclinic Growth',
        multiplier: 2.2,
        setupFee: 6000,
        maxUsers: 20,
        maxBranches: 3,
        description: 'Multi-specialty clinics with integrated pharmacy & lab billing.',
        features: ['Up to 15 Doctors', 'Integrated Pharmacy', 'Lab Report PDF', 'WhatsApp Rx Delivery'],
        isPopular: true,
      },
      {
        name: 'Medical Chain',
        multiplier: 4.2,
        setupFee: 15000,
        maxUsers: 80,
        maxBranches: 15,
        description: 'Multi-center clinics with ABDM readiness & central analytics.',
        features: ['Unlimited Doctors', 'Central EMR Vault', 'Insurance TPA Desk', 'Custom HL7/FHIR'],
      },
    ],
  },
  {
    code: 'ERP-10',
    name: 'Apartment Management',
    slug: 'apartment-management',
    category: 'Community & Housing',
    shortFocus: 'Recurring community operations',
    description:
      'Automated maintenance billing, visitor & gate security, facility booking, helpdesk tickets, and society accounting.',
    iconName: 'Home',
    modules: ['Maintenance Billing', 'Visitor Gatekeeper', 'Facility Booking', 'Society Accounting', 'Resident Noticeboard'],
    baseMonthly: 1999,
    plans: [
      {
        name: 'Society Basic',
        multiplier: 1,
        setupFee: 2000,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Up to 100 flats with maintenance invoicing & resident app.',
        features: ['Up to 100 Flats', 'Auto Maintenance Bills', 'Complaint Tracker', 'Noticeboard'],
      },
      {
        name: 'Gated Community Pro',
        multiplier: 2.2,
        setupFee: 5000,
        maxUsers: 15,
        maxBranches: 2,
        description: 'Gate security app, clubhouse booking & full society ledger.',
        features: ['Up to 450 Flats', 'Visitor & Delivery Gate App', 'Clubhouse Booking', 'Income & Expense Ledger'],
        isPopular: true,
      },
      {
        name: 'Township Enterprise',
        multiplier: 4.5,
        setupFee: 15000,
        maxUsers: 50,
        maxBranches: 10,
        description: 'Mega townships with multi-tower accounting & vendor AMC.',
        features: ['Unlimited Flats', 'Multi-Tower Accounting', 'Utility Meter Sync', 'Dedicated Onboarding'],
      },
    ],
  },
  {
    code: 'ERP-11',
    name: 'Laundry Management',
    slug: 'laundry-management',
    category: 'Retail & Services',
    shortFocus: 'Order tracking',
    description:
      'Garment tagging & barcode tracking, wash/iron/dry-clean stage workflow, pickup-delivery app, and express pricing.',
    iconName: 'Shirt',
    modules: ['Garment Tagging', 'Processing Stages', 'Pickup & Delivery App', 'Express Pricing', 'Customer Subscriptions'],
    baseMonthly: 1599,
    plans: [
      {
        name: 'Store Starter',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 4,
        maxBranches: 1,
        description: 'Single store counter POS with garment tag printing.',
        features: ['Barcode Garment Tags', 'Wash/Press Stage Track', 'SMS Ready Alerts', 'Customer Ledger'],
      },
      {
        name: 'Hub & Spoke Pro',
        multiplier: 2.1,
        setupFee: 4000,
        maxUsers: 15,
        maxBranches: 5,
        description: 'Central processing plant with multiple drop-off stores & riders.',
        features: ['5 Drop-off Stores', 'Rider Pickup App', 'Prepaid Wash Packages', 'Plant Dispatch Manifest'],
        isPopular: true,
      },
      {
        name: 'Laundry Chain',
        multiplier: 3.8,
        setupFee: 10000,
        maxUsers: 50,
        maxBranches: 25,
        description: 'Franchise-ready dry cleaning & commercial linen ERP.',
        features: ['25+ Outlets', 'B2B Hotel Linen Billing', 'Franchise Settlements', 'Customer Mobile App'],
      },
    ],
  },
  {
    code: 'ERP-12',
    name: 'Distributor ERP',
    slug: 'distributor-erp',
    category: 'Wholesale & Supply',
    shortFocus: 'Stock and dealer management',
    description:
      'Multi-warehouse batch & expiry inventory, dealer credit limits, beat-plan sales app, GST e-invoicing, and scheme engine.',
    iconName: 'Warehouse',
    modules: ['Batch & Expiry Stock', 'Dealer Credit Control', 'Field Sales Beat App', 'GST E-Invoicing', 'Scheme & Discounts'],
    baseMonthly: 3499,
    plans: [
      {
        name: 'Wholesale Basic',
        multiplier: 1,
        setupFee: 4000,
        maxUsers: 8,
        maxBranches: 1,
        description: 'Single godown inventory, GST billing & party outstanding.',
        features: ['1 Warehouse', 'GST E-Invoice & E-Way', 'Party Outstanding', 'Price Lists'],
      },
      {
        name: 'Distributor Growth',
        multiplier: 2.1,
        setupFee: 8000,
        maxUsers: 25,
        maxBranches: 4,
        description: 'Field salesman order app, credit limits & promotional schemes.',
        features: ['4 Warehouses', 'Salesman Beat App', 'Credit Limit Blocking', 'Freebies & Schemes'],
        isPopular: true,
      },
      {
        name: 'Enterprise Supply',
        multiplier: 4,
        setupFee: 20000,
        maxUsers: 100,
        maxBranches: 20,
        description: 'Regional C&F and super-stockist network with dealer portal.',
        features: ['20 Warehouses', 'B2B Dealer Self-Order', 'Batch Recall & Audit', 'ERP/Tally Two-Way Sync'],
      },
    ],
  },
  {
    code: 'ERP-13',
    name: 'Vehicle Rental ERP',
    slug: 'vehicle-rental-erp',
    category: 'Mobility & Fleet',
    shortFocus: 'Booking and fleet operations',
    description:
      'Fleet availability calendar, odometer & fuel logs, security deposit handling, challan/maintenance alerts, and contract PDFs.',
    iconName: 'Car',
    modules: ['Fleet Calendar', 'Digital Rental Agreement', 'Maintenance & Insurance', 'Deposit & Refunds', 'GPS Integration'],
    baseMonthly: 2499,
    plans: [
      {
        name: 'Fleet Starter',
        multiplier: 1,
        setupFee: 2500,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Manage up to 25 vehicles with booking calendar & agreements.',
        features: ['Up to 25 Vehicles', 'DL/KYC Verification', 'Hourly & Daily Tariffs', 'Deposit Ledger'],
      },
      {
        name: 'Mobility Pro',
        multiplier: 2.1,
        setupFee: 5500,
        maxUsers: 18,
        maxBranches: 5,
        description: 'Multi-hub fleet transfers, maintenance alerts & online booking.',
        features: ['Up to 150 Vehicles', 'Service & PUC Alerts', 'Online Booking Engine', 'Damage Checklist App'],
        isPopular: true,
      },
      {
        name: 'Enterprise Fleet',
        multiplier: 4,
        setupFee: 14000,
        maxUsers: 60,
        maxBranches: 25,
        description: 'Corporate leasing & self-drive networks with telematics API.',
        features: ['Unlimited Vehicles', 'Corporate Monthly Billing', 'GPS & Immobilizer API', 'Fleet ROI Analytics'],
      },
    ],
  },
  {
    code: 'ERP-14',
    name: 'Gym Management',
    slug: 'gym-management',
    category: 'Fitness & Sports',
    shortFocus: 'Membership renewals',
    description:
      'Biometric/QR check-in, membership & PT renewal automation, workout/diet plans, freeze tracking, and trainer payouts.',
    iconName: 'Dumbbell',
    modules: ['QR & Biometric Access', 'Renewal Automation', 'PT & Diet Plans', 'Trainer Commissions', 'Member App'],
    baseMonthly: 1499,
    plans: [
      {
        name: 'Studio Fit',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 4,
        maxBranches: 1,
        description: 'Up to 300 active members with expiry alerts & billing.',
        features: ['Up to 300 Members', 'WhatsApp Expiry Alerts', 'QR Check-in', 'Membership Freeze'],
      },
      {
        name: 'Fitness Club Pro',
        multiplier: 2,
        setupFee: 3500,
        maxUsers: 12,
        maxBranches: 3,
        description: 'Biometric turnstile sync, PT sessions & member workout app.',
        features: ['Up to 1,500 Members', 'Biometric Access Sync', 'PT Session Tracking', 'Diet & Workout Builder'],
        isPopular: true,
      },
      {
        name: 'Gym Chain Enterprise',
        multiplier: 3.8,
        setupFee: 10000,
        maxUsers: 50,
        maxBranches: 20,
        description: 'Multi-city fitness brands with roaming access & franchise BI.',
        features: ['Unlimited Members', 'All-Access Roaming', 'Auto-Debit Subscriptions', 'Franchise Dashboard'],
      },
    ],
  },
  {
    code: 'ERP-15',
    name: 'School ERP',
    slug: 'school-erp',
    category: 'Education',
    shortFocus: 'Institutional management',
    description:
      'Admissions, CBSE/ICSE report cards, transport GPS routes, hostel & library, payroll, and parent-teacher communication.',
    iconName: 'School',
    modules: ['Admissions & SIS', 'Exams & Report Cards', 'Fee & Scholarships', 'Transport & GPS', 'HR & Payroll'],
    baseMonthly: 3999,
    plans: [
      {
        name: 'Primary School',
        multiplier: 1,
        setupFee: 5000,
        maxUsers: 15,
        maxBranches: 1,
        description: 'Core SIS, attendance, fee collection & report cards up to 500 students.',
        features: ['Up to 500 Students', 'Admissions & TC', 'Fee & Fine Engine', 'Parent App'],
      },
      {
        name: 'K-12 Institution',
        multiplier: 2.2,
        setupFee: 12000,
        maxUsers: 50,
        maxBranches: 2,
        description: 'Complete K-12 operations including transport, library & payroll.',
        features: ['Up to 2,500 Students', 'Transport Route & Bus', 'Library & Hostel', 'Staff Payroll & Leave'],
        isPopular: true,
      },
      {
        name: 'University / Trust',
        multiplier: 4.5,
        setupFee: 28000,
        maxUsers: 200,
        maxBranches: 15,
        description: 'Multi-campus educational trusts with consolidated finance & LMS.',
        features: ['Unlimited Students', 'Multi-Campus Trust BI', 'LMS & Online Exams', 'Dedicated Implementation'],
      },
    ],
  },
  {
    code: 'ERP-16',
    name: 'Recruitment ATS',
    slug: 'recruitment-ats',
    category: 'HR & Staffing',
    shortFocus: 'Hiring workflows',
    description:
      'Job requisition approvals, resume parsing, kanban interview pipelines, client submissions, and placement invoicing.',
    iconName: 'UserCheck',
    modules: ['Job Requisitions', 'Resume Parser', 'Interview Pipeline', 'Client Portal', 'Placement Billing'],
    baseMonthly: 2199,
    plans: [
      {
        name: 'Hiring Team',
        multiplier: 1,
        setupFee: 1500,
        maxUsers: 5,
        maxBranches: 1,
        description: 'In-house HR teams managing up to 15 active job openings.',
        features: ['15 Active Jobs', 'Career Page Widget', 'Interview Scorecards', 'Offer Letter Templates'],
      },
      {
        name: 'Staffing Agency Pro',
        multiplier: 2.1,
        setupFee: 4000,
        maxUsers: 20,
        maxBranches: 3,
        description: 'Built for recruitment agencies with client portals & fee tracking.',
        features: ['Unlimited Jobs', 'AI Resume Parsing', 'Client Submission Portal', 'Placement Fee Invoicing'],
        isPopular: true,
      },
      {
        name: 'Enterprise Talent',
        multiplier: 4,
        setupFee: 12000,
        maxUsers: 80,
        maxBranches: 15,
        description: 'High-volume RPO & enterprise talent acquisition with HRMS sync.',
        features: ['Custom Approval Flows', 'HRMS & Payroll Sync', 'Diversity & SLA Reports', 'SSO / SAML'],
      },
    ],
  },
  {
    code: 'ERP-17',
    name: 'Pest Control ERP',
    slug: 'pest-control-erp',
    category: 'Field Services',
    shortFocus: 'Recurring service contracts',
    description:
      'AMC contract scheduling, chemical usage & batch compliance, technician visit checklists, and renewal alerts.',
    iconName: 'Bug',
    modules: ['AMC Contract Engine', 'Visit Scheduling', 'Chemical Compliance', 'Technician App', 'Audit Certificates'],
    baseMonthly: 1899,
    plans: [
      {
        name: 'Operator Basic',
        multiplier: 1,
        setupFee: 2000,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Manage residential & commercial pest visits and AMC dates.',
        features: ['Up to 300 Contracts', 'Auto Visit Reminders', 'Digital Service Report', 'GST Billing'],
      },
      {
        name: 'Commercial Pro',
        multiplier: 2,
        setupFee: 4500,
        maxUsers: 18,
        maxBranches: 4,
        description: 'Chemical consumption logs, QR bait station tracking & renewals.',
        features: ['Up to 2,000 Contracts', 'QR Bait Station Audit', 'Chemical Stock Logs', 'Renewal Pipeline'],
        isPopular: true,
      },
      {
        name: 'National Pest ERP',
        multiplier: 3.8,
        setupFee: 11000,
        maxUsers: 60,
        maxBranches: 20,
        description: 'Multi-branch commercial pest control with enterprise SLA portals.',
        features: ['Unlimited Contracts', 'Corporate Client Portal', 'ISO/FSSAI Audit PDFs', 'ERP Accounting Sync'],
      },
    ],
  },
  {
    code: 'ERP-18',
    name: 'Manufacturing ERP',
    slug: 'manufacturing-erp',
    category: 'Industrial & Ops',
    shortFocus: 'Production management',
    description:
      'Multi-level BOM, MRP & work orders, shop-floor job cards, quality inspection, subcontracting, and finished goods costing.',
    iconName: 'Factory',
    modules: ['Multi-Level BOM', 'MRP & Work Orders', 'Shop Floor Tracking', 'Quality Control', 'Job-Work Subcontract'],
    baseMonthly: 5499,
    plans: [
      {
        name: 'Workshop Lite',
        multiplier: 1,
        setupFee: 8000,
        maxUsers: 8,
        maxBranches: 1,
        description: 'Single factory unit with BOM, work orders & raw material stock.',
        features: ['1 Factory Unit', 'Single-Level BOM', 'Production Orders', 'RM & FG Inventory'],
      },
      {
        name: 'Factory Growth',
        multiplier: 2.2,
        setupFee: 18000,
        maxUsers: 30,
        maxBranches: 3,
        description: 'MRP planning, job-work challans, QC gates & machine downtime.',
        features: ['3 Factory Units', 'Multi-Level BOM & MRP', 'Job-Work Subcontracting', 'Batch QC & Rejection'],
        isPopular: true,
      },
      {
        name: 'Industrial Enterprise',
        multiplier: 4.5,
        setupFee: 40000,
        maxUsers: 150,
        maxBranches: 15,
        description: 'Multi-plant manufacturing with IoT machine telemetry & costing.',
        features: ['Unlimited Plants', 'Standard vs Actual Costing', 'IoT PLC Integration', 'Dedicated Architect'],
      },
    ],
  },
  {
    code: 'ERP-19',
    name: 'Insurance Agency CRM',
    slug: 'insurance-agency-crm',
    category: 'Real Estate & Finance',
    shortFocus: 'Agent management',
    description:
      'Policy lifecycle tracking, automated renewal reminders, POSP agent hierarchy & commission payouts, and claims desk.',
    iconName: 'ShieldCheck',
    modules: ['Policy Vault', 'Renewal Reminders', 'POSP Agent Hierarchy', 'Commission Payouts', 'Claims Tracker'],
    baseMonthly: 2299,
    plans: [
      {
        name: 'Advisor Desk',
        multiplier: 1,
        setupFee: 2000,
        maxUsers: 5,
        maxBranches: 1,
        description: 'Individual advisors & small agencies tracking policy renewals.',
        features: ['Up to 1,500 Policies', 'WhatsApp Renewal Alerts', 'Family Portfolio View', 'Claims Log'],
      },
      {
        name: 'Agency Growth',
        multiplier: 2.1,
        setupFee: 5000,
        maxUsers: 25,
        maxBranches: 5,
        description: 'POSP agent onboarding, multi-insurer commission reconciliation.',
        features: ['Up to 15,000 Policies', 'POSP Agent Portal', 'Commission Reconciliation', 'Quote Comparison'],
        isPopular: true,
      },
      {
        name: 'Broking Enterprise',
        multiplier: 4.2,
        setupFee: 15000,
        maxUsers: 120,
        maxBranches: 30,
        description: 'Licensed corporate brokers with IRDAI compliance & API feeds.',
        features: ['Unlimited Policies', 'IRDAI MIS Reports', 'Insurer API Sync', 'Multi-Tier Payouts'],
      },
    ],
  },
  {
    code: 'ERP-20',
    name: 'Digital Marketing Agency ERP',
    slug: 'digital-marketing-agency-erp',
    category: 'Agency & Creative',
    shortFocus: 'Client and campaign management',
    description:
      'Client retainers, campaign deliverables, media spend tracking, timesheets, profitability reports, and automated client billing.',
    iconName: 'Megaphone',
    modules: ['Client Retainers', 'Campaign Tasks', 'Media Spend & ROAS', 'Time & Utilization', 'Auto Retainer Billing'],
    baseMonthly: 2499,
    plans: [
      {
        name: 'Boutique Agency',
        multiplier: 1,
        setupFee: 2000,
        maxUsers: 8,
        maxBranches: 1,
        description: 'Manage up to 15 client retainers, tasks & monthly invoices.',
        features: ['Up to 15 Clients', 'Sprint & Deliverable Boards', 'Auto Retainer Invoices', 'Timesheets'],
      },
      {
        name: 'Performance Agency Pro',
        multiplier: 2,
        setupFee: 4500,
        maxUsers: 25,
        maxBranches: 3,
        description: 'Client portal, ad-spend margins, and project profitability.',
        features: ['Up to 60 Clients', 'Client Approval Portal', 'Ad-Spend Reconciliation', 'Team Utilization BI'],
        isPopular: true,
      },
      {
        name: 'Network Agency',
        multiplier: 3.8,
        setupFee: 12000,
        maxUsers: 100,
        maxBranches: 12,
        description: 'Multi-office creative & performance networks with P&L per client.',
        features: ['Unlimited Clients', 'Multi-Currency Billing', 'Client P&L Analytics', 'White-Label Portal'],
      },
    ],
  },
];

async function seedSalesTeamIfEmpty() {
  const [{ value: repCount }] = await db.select({ value: count() }).from(salesPersons);
  if (repCount > 0) {
    console.log(`Sales team already seeded (${repCount} reps found). Skipping.`);
    return;
  }

  console.log('Seeding field salespersons, product demo training, daily assignments & visits...');
  const allProducts = await db.select().from(products);
  if (allProducts.length === 0) return;

  const insertedReps = await db
    .insert(salesPersons)
    .values([
      {
        employeeCode: 'REP-001',
        name: 'Priya Nair',
        email: 'priya.nair@ethertrix.com',
        phone: '+91 98451 22001',
        territory: 'Bengaluru South & Central',
        dailyTargetAmount: '45000.00',
        commissionRate: '6.00',
        status: 'active',
      },
      {
        employeeCode: 'REP-002',
        name: 'Rahul Verma',
        email: 'rahul.verma@ethertrix.com',
        phone: '+91 98112 33002',
        territory: 'Delhi NCR & Gurugram',
        dailyTargetAmount: '40000.00',
        commissionRate: '5.50',
        status: 'active',
      },
      {
        employeeCode: 'REP-003',
        name: 'Sneha Kulkarni',
        email: 'sneha.kulkarni@ethertrix.com',
        phone: '+91 98223 44003',
        territory: 'Mumbai & Pune',
        dailyTargetAmount: '50000.00',
        commissionRate: '6.00',
        status: 'active',
      },
      {
        employeeCode: 'REP-004',
        name: 'Aravind Raj',
        email: 'aravind.raj@ethertrix.com',
        phone: '+91 98404 55004',
        territory: 'Chennai & Coimbatore',
        dailyTargetAmount: '35000.00',
        commissionRate: '5.00',
        status: 'active',
      },
    ])
    .returning();

  // Assign & certify products for each salesperson
  const trainingRows = [
    { repIdx: 0, prodIdx: 0, status: 'expert' as const, score: 96 },
    { repIdx: 0, prodIdx: 14, status: 'demo_certified' as const, score: 91 },
    { repIdx: 0, prodIdx: 8, status: 'in_training' as const, score: 72 },
    { repIdx: 1, prodIdx: 7, status: 'expert' as const, score: 94 },
    { repIdx: 1, prodIdx: 5, status: 'demo_certified' as const, score: 88 },
    { repIdx: 1, prodIdx: 11, status: 'assigned' as const, score: 0 },
    { repIdx: 2, prodIdx: 2, status: 'expert' as const, score: 95 },
    { repIdx: 2, prodIdx: 17, status: 'demo_certified' as const, score: 89 },
    { repIdx: 2, prodIdx: 19, status: 'demo_certified' as const, score: 90 },
    { repIdx: 3, prodIdx: 1, status: 'demo_certified' as const, score: 87 },
    { repIdx: 3, prodIdx: 13, status: 'expert' as const, score: 93 },
  ];

  for (const tr of trainingRows) {
    const prod = allProducts[tr.prodIdx];
    const rep = insertedReps[tr.repIdx];
    if (!prod || !rep) continue;
    await db.insert(salesPersonProductTraining).values({
      salesPersonId: rep.id,
      productId: prod.id,
      trainingStatus: tr.status,
      demoScore: tr.score,
      certifiedAt:
        tr.status === 'demo_certified' || tr.status === 'expert'
          ? new Date()
          : null,
      notes: 'Product demo readiness assessment',
    });
  }

  const today = new Date().toISOString().slice(0, 10);
  const assignments = await db
    .insert(dailySalesAssignments)
    .values([
      {
        assignmentDate: today,
        salesPersonId: insertedReps[0].id,
        productId: allProducts[0].id, // Coaching Centre ERP
        targetVisits: 6,
        targetDemos: 4,
        targetConversions: 1,
        status: 'in_progress',
        notes: 'Focus on Jayanagar & Indiranagar coaching hubs',
      },
      {
        assignmentDate: today,
        salesPersonId: insertedReps[1].id,
        productId: allProducts[7].id, // Restaurant POS
        targetVisits: 8,
        targetDemos: 5,
        targetConversions: 2,
        status: 'completed',
        notes: 'CyberHub & Sector 29 QSR outlets',
      },
      {
        assignmentDate: today,
        salesPersonId: insertedReps[2].id,
        productId: allProducts[2].id, // Construction ERP
        targetVisits: 4,
        targetDemos: 3,
        targetConversions: 1,
        status: 'in_progress',
        notes: 'Mid-size builders in Baner & Wakad',
      },
      {
        assignmentDate: today,
        salesPersonId: insertedReps[3].id,
        productId: allProducts[13].id, // Gym Management
        targetVisits: 6,
        targetDemos: 4,
        targetConversions: 1,
        status: 'assigned',
        notes: 'Anna Nagar & Adyar fitness studios',
      },
    ])
    .returning();

  await db.insert(fieldVisits).values([
    {
      visitNumber: 'VIS-2026-5001',
      assignmentId: assignments[0].id,
      salesPersonId: insertedReps[0].id,
      productId: allProducts[0].id,
      prospectName: 'Sandeep Joshi',
      prospectCompany: 'Excel JEE Academy',
      prospectPhone: '+91 98455 10021',
      location: 'Jayanagar 4th Block, Bengaluru',
      visitDate: today,
      demoGiven: true,
      outcome: 'converted',
      dealValue: '47980.00',
      commissionEarned: '2878.80',
      remarks: 'Annual Growth Academy plan closed after live batch-billing demo',
    },
    {
      visitNumber: 'VIS-2026-5002',
      assignmentId: assignments[1].id,
      salesPersonId: insertedReps[1].id,
      productId: allProducts[7].id,
      prospectName: 'Karan Arora',
      prospectCompany: 'Tandoor Tales Bistro',
      prospectPhone: '+91 98118 44012',
      location: 'DLF CyberHub, Gurugram',
      visitDate: today,
      demoGiven: true,
      outcome: 'converted',
      dealValue: '32620.00',
      commissionEarned: '1794.10',
      remarks: 'Signed up 2 outlets for Dine-In Pro POS',
    },
    {
      visitNumber: 'VIS-2026-5003',
      assignmentId: assignments[2].id,
      salesPersonId: insertedReps[2].id,
      productId: allProducts[2].id,
      prospectName: 'Nitin Deshmukh',
      prospectCompany: 'Sahyadri Developers',
      prospectPhone: '+91 98230 77812',
      location: 'Baner Road, Pune',
      visitDate: today,
      demoGiven: true,
      outcome: 'follow_up',
      dealValue: '0.00',
      commissionEarned: '0.00',
      remarks: 'BOQ variance demo liked; CFO review scheduled Friday',
    },
    {
      visitNumber: 'VIS-2026-5004',
      assignmentId: assignments[3].id,
      salesPersonId: insertedReps[3].id,
      productId: allProducts[13].id,
      prospectName: 'Karthik Subramanian',
      prospectCompany: 'IronCore Fitness',
      prospectPhone: '+91 98409 88901',
      location: 'Anna Nagar West, Chennai',
      visitDate: today,
      demoGiven: true,
      outcome: 'demo_done',
      dealValue: '0.00',
      commissionEarned: '0.00',
      remarks: 'Requested biometric turnstile pricing sheet',
    },
  ]);
}

async function seed() {
  console.log('Checking existing data...');
  const [{ value: productCount }] = await db.select({ value: count() }).from(products);
  if (productCount > 0) {
    console.log(`Database already seeded (${productCount} products found).`);
    await seedSalesTeamIfEmpty();
    await pool.end();
    return;
  }

  console.log('Seeding users...');
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const salesHash = await bcrypt.hash('Sales@123', 10);
  const financeHash = await bcrypt.hash('Finance@123', 10);

  const insertedUsers = await db
    .insert(users)
    .values([
      {
        name: 'Arjun Mehta',
        email: 'admin@ethertrix.com',
        passwordHash: adminHash,
        role: 'admin',
      },
      {
        name: 'Priya Nair',
        email: 'sales@ethertrix.com',
        passwordHash: salesHash,
        role: 'sales_manager',
      },
      {
        name: 'Karthik Rao',
        email: 'finance@ethertrix.com',
        passwordHash: financeHash,
        role: 'finance',
      },
    ])
    .returning();

  const salesRep = insertedUsers[1];
  const financeUser = insertedUsers[2];

  console.log('Seeding 20 ERP products and 60 plans...');
  const insertedProducts = [];
  const insertedPlans = [];

  for (let idx = 0; idx < PRODUCT_CATALOG.length; idx++) {
    const item = PRODUCT_CATALOG[idx];
    const [prod] = await db
      .insert(products)
      .values({
        code: item.code,
        name: item.name,
        slug: item.slug,
        category: item.category,
        shortFocus: item.shortFocus,
        description: item.description,
        modules: item.modules,
        iconName: item.iconName,
        sortOrder: idx + 1,
      })
      .returning();
    insertedProducts.push(prod);

    for (let pIdx = 0; pIdx < item.plans.length; pIdx++) {
      const p = item.plans[pIdx];
      const monthly = Math.round(item.baseMonthly * p.multiplier);
      const quarterly = Math.round(monthly * 3 * 0.92); // 8% quarterly discount
      const annual = Math.round(monthly * 12 * 0.8); // 20% annual discount

      const [plan] = await db
        .insert(productPlans)
        .values({
          productId: prod.id,
          name: p.name,
          code: `${item.code}-P${pIdx + 1}`,
          description: p.description,
          monthlyPrice: monthly.toFixed(2),
          quarterlyPrice: quarterly.toFixed(2),
          annualPrice: annual.toFixed(2),
          setupFee: p.setupFee.toFixed(2),
          maxUsers: p.maxUsers,
          maxBranches: p.maxBranches,
          features: p.features,
          isPopular: Boolean(p.isPopular),
        })
        .returning();
      insertedPlans.push(plan);
    }
  }

  console.log('Seeding B2B customers...');
  const insertedCustomers = await db
    .insert(customers)
    .values([
      {
        companyName: 'Apex Scholars Academy',
        contactName: 'Vikram Sharma',
        email: 'vikram@apexscholars.in',
        phone: '+91 98450 11223',
        gstin: '29AABCA1234F1Z5',
        billingAddress: '42 Indiranagar 100ft Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        industry: 'Education',
        status: 'active',
      },
      {
        companyName: 'Aura Wellness & Spa',
        contactName: 'Meera Krishnan',
        email: 'meera@aurawellness.in',
        phone: '+91 98201 44556',
        gstin: '27AADCA8899K1Z2',
        billingAddress: '18 Bandra West Linking Road',
        city: 'Mumbai',
        state: 'Maharashtra',
        industry: 'Wellness & Beauty',
        status: 'active',
      },
      {
        companyName: 'BuildRight Infra Pvt Ltd',
        contactName: 'Suresh Reddy',
        email: 'suresh@buildrightinfra.com',
        phone: '+91 99001 77889',
        gstin: '36AABCB5544L1Z8',
        billingAddress: 'Plot 14 HITEC City',
        city: 'Hyderabad',
        state: 'Telangana',
        industry: 'Construction',
        status: 'active',
      },
      {
        companyName: 'SpiceRoute Hospitality',
        contactName: 'Rohan Malhotra',
        email: 'rohan@spiceroute.co.in',
        phone: '+91 98111 33445',
        gstin: '07AABCS2211M1Z1',
        billingAddress: 'Connaught Place Block B',
        city: 'New Delhi',
        state: 'Delhi',
        industry: 'Food & Beverage',
        status: 'active',
      },
      {
        companyName: 'CarePlus Polyclinics',
        contactName: 'Dr. Ananya Iyer',
        email: 'ananya@careplusclinics.in',
        phone: '+91 98400 66778',
        gstin: '33AABCC9988N1Z4',
        billingAddress: '88 Anna Nagar East',
        city: 'Chennai',
        state: 'Tamil Nadu',
        industry: 'Healthcare',
        status: 'active',
      },
      {
        companyName: 'Precision Gears & Auto',
        contactName: 'Rajesh Kulkarni',
        email: 'rajesh@precisiongears.in',
        phone: '+91 98220 99001',
        gstin: '27AABCP3322Q1Z9',
        billingAddress: 'MIDC Chakan Phase II',
        city: 'Pune',
        state: 'Maharashtra',
        industry: 'Manufacturing',
        status: 'active',
      },
      {
        companyName: 'MetroAqua Beverages',
        contactName: 'Deepak Verma',
        email: 'deepak@metroaqua.in',
        phone: '+91 97170 22334',
        gstin: '06AABCM7766R1Z3',
        billingAddress: 'Sector 18 Industrial Area',
        city: 'Gurugram',
        state: 'Haryana',
        industry: 'Distribution',
        status: 'lead',
      },
      {
        companyName: 'PixelPulse Digital',
        contactName: 'Neha Kapoor',
        email: 'neha@pixelpulsedigital.com',
        phone: '+91 98330 55667',
        gstin: '27AABCP6655T1Z6',
        billingAddress: 'Lower Parel Peninsula Park',
        city: 'Mumbai',
        state: 'Maharashtra',
        industry: 'Digital Marketing',
        status: 'active',
      },
    ])
    .returning();

  console.log('Seeding sample sales orders, invoices, subscriptions & payments...');
  const sampleDeals = [
    {
      customerIdx: 0, // Apex Scholars -> Coaching Centre ERP (Growth)
      productIdx: 0,
      planOffset: 1,
      cycle: 'annual' as const,
      qty: 2,
      stage: 'confirmed' as const,
      payRatio: 1,
      method: 'upi' as const,
    },
    {
      customerIdx: 1, // Aura Wellness -> Spa & Salon ERP (Salon Pro)
      productIdx: 1,
      planOffset: 1,
      cycle: 'annual' as const,
      qty: 3,
      stage: 'confirmed' as const,
      payRatio: 1,
      method: 'card' as const,
    },
    {
      customerIdx: 2, // BuildRight -> Construction ERP (Builder Growth)
      productIdx: 2,
      planOffset: 1,
      cycle: 'annual' as const,
      qty: 1,
      stage: 'confirmed' as const,
      payRatio: 0.5,
      method: 'bank_transfer' as const,
    },
    {
      customerIdx: 3, // SpiceRoute -> Restaurant POS (Dine-In Pro)
      productIdx: 7,
      planOffset: 1,
      cycle: 'quarterly' as const,
      qty: 4,
      stage: 'confirmed' as const,
      payRatio: 1,
      method: 'netbanking' as const,
    },
    {
      customerIdx: 4, // CarePlus -> Clinic Management (Polyclinic Growth)
      productIdx: 8,
      planOffset: 1,
      cycle: 'annual' as const,
      qty: 2,
      stage: 'confirmed' as const,
      payRatio: 0,
      method: 'upi' as const,
    },
    {
      customerIdx: 5, // Precision Gears -> Manufacturing ERP (Factory Growth)
      productIdx: 17,
      planOffset: 1,
      cycle: 'annual' as const,
      qty: 1,
      stage: 'negotiation' as const,
      payRatio: 0,
      method: 'bank_transfer' as const,
    },
    {
      customerIdx: 7, // PixelPulse -> Digital Marketing Agency ERP (Performance Pro)
      productIdx: 19,
      planOffset: 1,
      cycle: 'monthly' as const,
      qty: 1,
      stage: 'confirmed' as const,
      payRatio: 1,
      method: 'card' as const,
    },
  ];

  for (let i = 0; i < sampleDeals.length; i++) {
    const deal = sampleDeals[i];
    const customer = insertedCustomers[deal.customerIdx];
    const product = insertedProducts[deal.productIdx];
    const plan = insertedPlans[deal.productIdx * 3 + deal.planOffset];

    const unitPrice =
      deal.cycle === 'monthly'
        ? Number(plan.monthlyPrice)
        : deal.cycle === 'quarterly'
          ? Number(plan.quarterlyPrice)
          : Number(plan.annualPrice);
    const setupFee = Number(plan.setupFee);
    const subtotal = unitPrice * deal.qty + setupFee;
    const taxAmount = subtotal * 0.18;
    const totalAmount = subtotal + taxAmount;
    const paidAmount = totalAmount * deal.payRatio;
    const paymentStatus =
      deal.payRatio === 1 ? 'paid' : deal.payRatio > 0 ? 'partial' : 'unpaid';

    const [order] = await db
      .insert(salesOrders)
      .values({
        orderNumber: `SO-2026-100${i + 1}`,
        customerId: customer.id,
        salesRepId: salesRep.id,
        stage: deal.stage,
        subtotal: subtotal.toFixed(2),
        discountAmount: '0.00',
        taxRate: '18.00',
        taxAmount: taxAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        paidAmount: paidAmount.toFixed(2),
        paymentStatus,
        closedAt: deal.stage === 'confirmed' ? new Date() : null,
      })
      .returning();

    await db.insert(salesOrderItems).values({
      salesOrderId: order.id,
      productId: product.id,
      planId: plan.id,
      billingCycle: deal.cycle,
      quantity: deal.qty,
      unitPrice: unitPrice.toFixed(2),
      setupFee: setupFee.toFixed(2),
      lineTotal: subtotal.toFixed(2),
    });

    if (deal.stage === 'confirmed') {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 15);
      const [inv] = await db
        .insert(invoices)
        .values({
          invoiceNumber: `INV-2026-200${i + 1}`,
          salesOrderId: order.id,
          customerId: customer.id,
          dueDate,
          subtotal: order.subtotal,
          discountAmount: order.discountAmount,
          taxAmount: order.taxAmount,
          totalAmount: order.totalAmount,
          paidAmount: paidAmount.toFixed(2),
          status: deal.payRatio === 1 ? 'paid' : deal.payRatio > 0 ? 'partial' : 'issued',
        })
        .returning();

      const periodEnd = new Date();
      if (deal.cycle === 'monthly') periodEnd.setMonth(periodEnd.getMonth() + 1);
      else if (deal.cycle === 'quarterly') periodEnd.setMonth(periodEnd.getMonth() + 3);
      else periodEnd.setFullYear(periodEnd.getFullYear() + 1);

      await db.insert(subscriptions).values({
        subscriptionNumber: `SUB-2026-300${i + 1}`,
        customerId: customer.id,
        productId: product.id,
        planId: plan.id,
        salesOrderId: order.id,
        billingCycle: deal.cycle,
        unitPrice: unitPrice.toFixed(2),
        seats: deal.qty,
        status: deal.payRatio > 0 ? 'active' : 'trialing',
        currentPeriodEnd: periodEnd,
        autoRenew: true,
      });

      if (deal.payRatio > 0) {
        await db.insert(payments).values({
          paymentNumber: `PAY-2026-400${i + 1}`,
          invoiceId: inv.id,
          salesOrderId: order.id,
          customerId: customer.id,
          amount: paidAmount.toFixed(2),
          method: deal.method,
          gatewayRef: `TXN-${deal.method.toUpperCase()}-980${i + 1}`,
          status: 'completed',
          recordedById: financeUser.id,
          notes: 'Initial portal payment',
        });
      }
    }
  }

  await seedSalesTeamIfEmpty();
  console.log('Seed completed successfully!');
  await pool.end();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await pool.end();
  process.exit(1);
});
