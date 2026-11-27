import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { asc, count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  employees,
  employeeRoles,
  erpRoles,
  hrDepartments,
  hrDesignations,
  hrAttendance,
  hrLeaves,
  hrIncentives,
  hrPerformanceReviews,
  hrPayroll,
} from '../db/schema.js';
import { ensureRolesSeeded } from './rbac.js';

const employeeSchema = z.object({
  employeeCode: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  department: z.string().min(2),
  designation: z.string().min(2),
  employmentType: z.enum(['full_time', 'part_time', 'contract']).default('full_time'),
  contractCompany: z.string().optional().nullable(),
  joinDate: z.string().min(8),
  baseSalary: z.coerce.number().nonnegative(),
  hraAllowance: z.coerce.number().nonnegative().default(0),
  otherAllowance: z.coerce.number().nonnegative().default(0),
  bankAccount: z.string().optional().nullable(),
  panNumber: z.string().optional().nullable(),
  status: z.enum(['active', 'on_leave', 'terminated']).default('active'),
  roleIds: z.array(z.coerce.number().int().positive()).optional(),
});

const attendanceSchema = z.object({
  employeeId: z.coerce.number().int().positive(),
  attendanceDate: z.string().min(8),
  checkIn: z.string().default('09:30'),
  checkOut: z.string().default('18:30'),
  status: z.enum(['present', 'absent', 'half_day', 'wfh', 'leave']).default('present'),
  notes: z.string().optional().nullable(),
});

const leaveSchema = z.object({
  employeeId: z.coerce.number().int().positive(),
  leaveType: z.enum(['casual', 'sick', 'earned', 'unpaid']).default('casual'),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  days: z.coerce.number().int().positive().default(1),
  reason: z.string().min(3),
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
});

const incentiveSchema = z.object({
  employeeId: z.coerce.number().int().positive(),
  title: z.string().min(2),
  category: z.enum(['sales_bonus', 'performance_bonus', 'festival_bonus', 'referral', 'overtime']).default('performance_bonus'),
  amount: z.coerce.number().positive(),
  awardMonth: z.string().min(7),
  status: z.enum(['pending', 'approved', 'paid']).default('approved'),
  notes: z.string().optional().nullable(),
});

const performanceSchema = z.object({
  employeeId: z.coerce.number().int().positive(),
  reviewPeriod: z.string().min(2),
  reviewerName: z.string().min(2),
  kpiScore: z.coerce.number().int().min(0).max(100),
  rating: z.coerce.number().int().min(1).max(5),
  goalsMet: z.string().min(2),
  feedback: z.string().optional().nullable(),
});

async function ensureOrgMastersSeeded() {
  await ensureRolesSeeded();
  const [{ value: deptCount }] = await db.select({ value: count() }).from(hrDepartments);
  if (deptCount === 0) {
    const depts = await db
      .insert(hrDepartments)
      .values([
        { code: 'EXEC', name: 'Executive & Admin', description: 'Leadership and company administration' },
        { code: 'SALES', name: 'Enterprise Sales', description: 'Field sales, product demos, and B2B deals' },
        { code: 'FIN', name: 'Finance & Billing', description: 'Invoicing, collections, GST, and payroll' },
        { code: 'CARE', name: 'Customer Care', description: 'Support tickets, onboarding, and client success' },
        { code: 'TECH', name: 'Engineering & Product', description: 'ERP software development and QA' },
      ])
      .returning();

    await db.insert(hrDesignations).values([
      { name: 'VP Operations', departmentId: depts[0].id, description: 'Executive operations lead' },
      { name: 'Regional Sales Manager', departmentId: depts[1].id, description: 'Leads regional field sales' },
      { name: 'Field Sales Executive', departmentId: depts[1].id, description: 'On-field demos and conversions' },
      { name: 'Sales Trainer', departmentId: depts[1].id, description: 'Trains reps on 20+ ERP products' },
      { name: 'Finance Lead', departmentId: depts[2].id, description: 'Manages billing & payroll' },
      { name: 'Support Specialist', departmentId: depts[3].id, description: 'Resolves client complaints & tickets' },
    ]);
  }
}

async function ensureHrSeeded() {
  await ensureOrgMastersSeeded();
  const [{ value: empCount }] = await db.select({ value: count() }).from(employees);
  if (empCount > 0) return;

  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const inserted = await db
    .insert(employees)
    .values([
      {
        employeeCode: 'EMP-101',
        name: 'Arjun Mehta',
        email: 'arjun.mehta@ethertrix.com',
        phone: '+91 98450 10101',
        department: 'Executive & Admin',
        designation: 'VP Operations',
        employmentType: 'full_time',
        joinDate: '2024-03-15',
        baseSalary: '95000.00',
        hraAllowance: '35000.00',
        otherAllowance: '15000.00',
        bankAccount: 'HDFC-XXXX-8821',
        panNumber: 'ABCDE1234F',
        status: 'active',
      },
      {
        employeeCode: 'EMP-102',
        name: 'Priya Nair',
        email: 'priya.nair@ethertrix.com',
        phone: '+91 98451 22001',
        department: 'Enterprise Sales',
        designation: 'Regional Sales Manager',
        employmentType: 'full_time',
        joinDate: '2024-07-01',
        baseSalary: '55000.00',
        hraAllowance: '20000.00',
        otherAllowance: '10000.00',
        bankAccount: 'ICICI-XXXX-4412',
        panNumber: 'BCDEF2345G',
        status: 'active',
      },
      {
        employeeCode: 'EMP-103',
        name: 'Karthik Rao',
        email: 'karthik.rao@ethertrix.com',
        phone: '+91 98452 33002',
        department: 'Finance & Billing',
        designation: 'Finance Lead',
        employmentType: 'full_time',
        joinDate: '2025-01-10',
        baseSalary: '60000.00',
        hraAllowance: '22000.00',
        otherAllowance: '8000.00',
        bankAccount: 'SBI-XXXX-9910',
        panNumber: 'CDEFG3456H',
        status: 'active',
      },
      {
        employeeCode: 'EMP-104',
        name: 'Divya Menon',
        email: 'divya.menon@ethertrix.com',
        phone: '+91 98450 77001',
        department: 'Customer Care',
        designation: 'Support Specialist',
        employmentType: 'full_time',
        joinDate: '2025-05-20',
        baseSalary: '35000.00',
        hraAllowance: '12000.00',
        otherAllowance: '5000.00',
        bankAccount: 'AXIS-XXXX-7723',
        panNumber: 'DEFGH4567J',
        status: 'active',
      },
    ])
    .returning();

  for (const emp of inserted) {
    await db.insert(hrAttendance).values({
      employeeId: emp.id,
      attendanceDate: today,
      checkIn: '09:30',
      checkOut: '18:30',
      status: 'present',
      notes: 'On time',
    });
  }

  await db.insert(hrLeaves).values({
    leaveNumber: 'LVE-2026-001',
    employeeId: inserted[3].id,
    leaveType: 'casual',
    startDate: today,
    endDate: today,
    days: 1,
    reason: 'Personal family errand',
    status: 'pending',
  });

  await db.insert(hrIncentives).values([
    {
      employeeId: inserted[1].id,
      title: 'Q4 Top Deal Closer Bonus',
      category: 'sales_bonus',
      amount: '12500.00',
      awardMonth: month,
      status: 'approved',
      notes: 'Exceeded Coaching & School ERP targets',
    },
    {
      employeeId: inserted[3].id,
      title: 'Zero-Escalation CSAT Award',
      category: 'performance_bonus',
      amount: '5000.00',
      awardMonth: month,
      status: 'approved',
      notes: '98% CSAT score',
    },
  ]);

  await db.insert(hrPerformanceReviews).values([
    {
      employeeId: inserted[1].id,
      reviewPeriod: 'Q4 2026',
      reviewerName: 'Arjun Mehta',
      kpiScore: 94,
      rating: 5,
      goalsMet: '115% of quarterly ARR target achieved',
      feedback: 'Outstanding product demo conversions and field leadership.',
    },
    {
      employeeId: inserted[2].id,
      reviewPeriod: 'Q4 2026',
      reviewerName: 'Arjun Mehta',
      kpiScore: 89,
      rating: 4,
      goalsMet: '100% GST reconciliation & zero overdue audit flags',
      feedback: 'Strong control on receivables and payment settlements.',
    },
  ]);
}

export async function hrRoutes(fastify: FastifyInstance) {
  // Departments & Designations Masters CRUD
  fastify.get('/api/hr/departments', { preHandler: [fastify.authenticate] }, async () => {
    await ensureOrgMastersSeeded();
    const list = await db.select().from(hrDepartments).orderBy(asc(hrDepartments.name));
    return { departments: list };
  });

  fastify.post('/api/hr/departments', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const parsed = z.object({ code: z.string().min(2), name: z.string().min(2), description: z.string().optional().nullable() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid department payload' });
    const [dept] = await db.insert(hrDepartments).values({ ...parsed.data, code: parsed.data.code.toUpperCase() }).returning();
    return reply.code(201).send({ department: dept });
  });

  fastify.patch('/api/hr/departments/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = z.object({ code: z.string().min(2).optional(), name: z.string().min(2).optional(), description: z.string().optional().nullable() }).safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid department update' });
    const [dept] = await db.update(hrDepartments).set(parsed.data).where(eq(hrDepartments.id, id)).returning();
    return { department: dept };
  });

  fastify.delete('/api/hr/departments/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(hrDepartments).where(eq(hrDepartments.id, id));
    return { ok: true };
  });

  fastify.get('/api/hr/designations', { preHandler: [fastify.authenticate] }, async () => {
    await ensureOrgMastersSeeded();
    const [list, depts] = await Promise.all([
      db.select().from(hrDesignations).orderBy(asc(hrDesignations.name)),
      db.select().from(hrDepartments),
    ]);
    const deptMap = new Map(depts.map((d) => [d.id, d.name]));
    return {
      designations: list.map((d) => ({
        ...d,
        departmentName: d.departmentId ? deptMap.get(d.departmentId) ?? 'General' : 'General',
      })),
    };
  });

  fastify.post('/api/hr/designations', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const parsed = z.object({ name: z.string().min(2), departmentId: z.coerce.number().int().positive().optional().nullable(), description: z.string().optional().nullable() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid designation payload' });
    const [desig] = await db.insert(hrDesignations).values(parsed.data).returning();
    return reply.code(201).send({ designation: desig });
  });

  fastify.patch('/api/hr/designations/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = z.object({ name: z.string().min(2).optional(), departmentId: z.coerce.number().int().positive().optional().nullable(), description: z.string().optional().nullable() }).safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid designation update' });
    const [desig] = await db.update(hrDesignations).set(parsed.data).where(eq(hrDesignations.id, id)).returning();
    return { designation: desig };
  });

  fastify.delete('/api/hr/designations/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(hrDesignations).where(eq(hrDesignations.id, id));
    return { ok: true };
  });

  // Employees CRUD (with multi-role support)
  fastify.get('/api/hr/employees', { preHandler: [fastify.authenticate] }, async () => {
    await ensureHrSeeded();
    const [list, empRoleRows, allRoles] = await Promise.all([
      db.select().from(employees).orderBy(desc(employees.createdAt)),
      db.select().from(employeeRoles),
      db.select().from(erpRoles),
    ]);
    const roleMap = new Map(allRoles.map((r) => [r.id, r]));

    return {
      employees: list.map((e) => {
        const assigned = empRoleRows
          .filter((er) => er.employeeId === e.id)
          .map((er) => roleMap.get(er.roleId))
          .filter(Boolean);
        return {
          ...e,
          roleIds: assigned.map((r) => r!.id),
          roles: assigned.map((r) => ({ id: r!.id, key: r!.key, name: r!.name })),
        };
      }),
    };
  });

  fastify.post('/api/hr/employees', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const parsed = employeeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid employee payload' });
    const { roleIds, ...empData } = parsed.data;
    const [emp] = await db
      .insert(employees)
      .values({
        ...empData,
        employeeCode: empData.employeeCode.toUpperCase(),
        email: empData.email.toLowerCase(),
        contractCompany: empData.employmentType === 'contract' ? (empData.contractCompany ?? null) : null,
        baseSalary: empData.baseSalary.toFixed(2),
        hraAllowance: empData.hraAllowance.toFixed(2),
        otherAllowance: empData.otherAllowance.toFixed(2),
      })
      .returning();

    if (roleIds && roleIds.length > 0) {
      await db.insert(employeeRoles).values(
        roleIds.map((roleId) => ({ employeeId: emp.id, roleId }))
      );
    }
    return reply.code(201).send({ employee: emp });
  });

  fastify.patch('/api/hr/employees/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = employeeSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid employee update' });
    const { roleIds, ...rest } = parsed.data;
    const patch: Record<string, unknown> = { ...rest };
    if (rest.baseSalary !== undefined) patch.baseSalary = rest.baseSalary.toFixed(2);
    if (rest.hraAllowance !== undefined) patch.hraAllowance = rest.hraAllowance.toFixed(2);
    if (rest.otherAllowance !== undefined) patch.otherAllowance = rest.otherAllowance.toFixed(2);
    if (rest.employeeCode !== undefined) patch.employeeCode = rest.employeeCode.toUpperCase();
    if (rest.employmentType && rest.employmentType !== 'contract') patch.contractCompany = null;

    const [emp] = await db.update(employees).set(patch).where(eq(employees.id, id)).returning();
    if (!emp) return reply.code(404).send({ error: 'Employee not found' });

    if (roleIds !== undefined) {
      await db.delete(employeeRoles).where(eq(employeeRoles.employeeId, id));
      if (roleIds.length > 0) {
        await db.insert(employeeRoles).values(
          roleIds.map((roleId) => ({ employeeId: id, roleId }))
        );
      }
    }
    return { employee: emp };
  });

  fastify.delete('/api/hr/employees/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(employees).where(eq(employees.id, id));
    return { ok: true };
  });

  // Attendance CRUD
  fastify.get('/api/hr/attendance', { preHandler: [fastify.authenticate] }, async () => {
    await ensureHrSeeded();
    const [rows, emps] = await Promise.all([
      db.select().from(hrAttendance).orderBy(desc(hrAttendance.attendanceDate), desc(hrAttendance.id)),
      db.select().from(employees),
    ]);
    const empMap = new Map(emps.map((e) => [e.id, e]));
    return {
      attendance: rows.map((r) => ({
        ...r,
        employeeName: empMap.get(r.employeeId)?.name ?? 'Unknown',
        employeeCode: empMap.get(r.employeeId)?.employeeCode ?? '',
        department: empMap.get(r.employeeId)?.department ?? '',
      })),
    };
  });

  fastify.post('/api/hr/attendance', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = attendanceSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid attendance payload' });
    const [record] = await db.insert(hrAttendance).values(parsed.data).returning();
    return reply.code(201).send({ attendance: record });
  });

  fastify.delete('/api/hr/attendance/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(hrAttendance).where(eq(hrAttendance.id, id));
    return { ok: true };
  });

  // Leaves CRUD
  fastify.get('/api/hr/leaves', { preHandler: [fastify.authenticate] }, async () => {
    await ensureHrSeeded();
    const [rows, emps] = await Promise.all([
      db.select().from(hrLeaves).orderBy(desc(hrLeaves.createdAt)),
      db.select().from(employees),
    ]);
    const empMap = new Map(emps.map((e) => [e.id, e]));
    return {
      leaves: rows.map((r) => ({
        ...r,
        employeeName: empMap.get(r.employeeId)?.name ?? 'Unknown',
        department: empMap.get(r.employeeId)?.department ?? '',
      })),
    };
  });

  fastify.post('/api/hr/leaves', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = leaveSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid leave payload' });
    const leaveNumber = `LVE-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const [leave] = await db.insert(hrLeaves).values({ ...parsed.data, leaveNumber }).returning();
    return reply.code(201).send({ leave });
  });

  fastify.patch('/api/hr/leaves/:id', { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = leaveSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid leave update' });
    const [leave] = await db.update(hrLeaves).set(parsed.data).where(eq(hrLeaves.id, id)).returning();
    if (!leave) return reply.code(404).send({ error: 'Leave not found' });
    return { leave };
  });

  // Incentives CRUD
  fastify.get('/api/hr/incentives', { preHandler: [fastify.authenticate] }, async () => {
    await ensureHrSeeded();
    const [rows, emps] = await Promise.all([
      db.select().from(hrIncentives).orderBy(desc(hrIncentives.createdAt)),
      db.select().from(employees),
    ]);
    const empMap = new Map(emps.map((e) => [e.id, e]));
    return {
      incentives: rows.map((r) => ({
        ...r,
        employeeName: empMap.get(r.employeeId)?.name ?? 'Unknown',
        department: empMap.get(r.employeeId)?.department ?? '',
      })),
    };
  });

  fastify.post('/api/hr/incentives', { preHandler: [fastify.requireRole(['admin', 'finance'])] }, async (request, reply) => {
    const parsed = incentiveSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid incentive payload' });
    const [inc] = await db
      .insert(hrIncentives)
      .values({ ...parsed.data, amount: parsed.data.amount.toFixed(2) })
      .returning();
    return reply.code(201).send({ incentive: inc });
  });

  fastify.patch('/api/hr/incentives/:id', { preHandler: [fastify.requireRole(['admin', 'finance'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = incentiveSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid incentive update' });
    const patch: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.amount !== undefined) patch.amount = parsed.data.amount.toFixed(2);
    const [inc] = await db.update(hrIncentives).set(patch).where(eq(hrIncentives.id, id)).returning();
    if (!inc) return reply.code(404).send({ error: 'Incentive not found' });
    return { incentive: inc };
  });

  fastify.delete('/api/hr/incentives/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(hrIncentives).where(eq(hrIncentives.id, id));
    return { ok: true };
  });

  // Performance Reviews CRUD
  fastify.get('/api/hr/performance', { preHandler: [fastify.authenticate] }, async () => {
    await ensureHrSeeded();
    const [rows, emps] = await Promise.all([
      db.select().from(hrPerformanceReviews).orderBy(desc(hrPerformanceReviews.createdAt)),
      db.select().from(employees),
    ]);
    const empMap = new Map(emps.map((e) => [e.id, e]));
    return {
      reviews: rows.map((r) => ({
        ...r,
        employeeName: empMap.get(r.employeeId)?.name ?? 'Unknown',
        designation: empMap.get(r.employeeId)?.designation ?? '',
      })),
    };
  });

  fastify.post('/api/hr/performance', { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] }, async (request, reply) => {
    const parsed = performanceSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid performance review payload' });
    const [review] = await db.insert(hrPerformanceReviews).values(parsed.data).returning();
    return reply.code(201).send({ review });
  });

  fastify.patch('/api/hr/performance/:id', { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = performanceSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid performance update' });
    const [review] = await db.update(hrPerformanceReviews).set(parsed.data).where(eq(hrPerformanceReviews.id, id)).returning();
    if (!review) return reply.code(404).send({ error: 'Review not found' });
    return { review };
  });

  fastify.delete('/api/hr/performance/:id', { preHandler: [fastify.requireRole(['admin'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(hrPerformanceReviews).where(eq(hrPerformanceReviews.id, id));
    return { ok: true };
  });

  // Payroll Generation & Management (Attendance-aware LOP calculation)
  fastify.get('/api/hr/payroll', { preHandler: [fastify.authenticate] }, async () => {
    await ensureHrSeeded();
    const [rows, emps] = await Promise.all([
      db.select().from(hrPayroll).orderBy(desc(hrPayroll.payMonth), desc(hrPayroll.id)),
      db.select().from(employees),
    ]);
    const empMap = new Map(emps.map((e) => [e.id, e]));
    return {
      payroll: rows.map((r) => ({
        ...r,
        employeeName: empMap.get(r.employeeId)?.name ?? 'Unknown',
        employeeCode: empMap.get(r.employeeId)?.employeeCode ?? '',
        department: empMap.get(r.employeeId)?.department ?? '',
        bankAccount: empMap.get(r.employeeId)?.bankAccount ?? '—',
      })),
    };
  });

  fastify.post('/api/hr/payroll/generate', { preHandler: [fastify.requireRole(['admin', 'finance'])] }, async (request, reply) => {
    const { payMonth } = (request.body as { payMonth?: string }) ?? {};
    const month = payMonth && payMonth.length >= 7 ? payMonth.slice(0, 7) : new Date().toISOString().slice(0, 7);

    const [activeEmps, allIncentives, existingSlips, allAttendance] = await Promise.all([
      db.select().from(employees).where(eq(employees.status, 'active')),
      db.select().from(hrIncentives).where(eq(hrIncentives.awardMonth, month)),
      db.select().from(hrPayroll).where(eq(hrPayroll.payMonth, month)),
      db.select().from(hrAttendance),
    ]);

    const existingEmpIds = new Set(existingSlips.map((s) => s.employeeId));
    const created = [];
    const STANDARD_WORKING_DAYS = 22;

    for (const emp of activeEmps) {
      if (existingEmpIds.has(emp.id)) continue;
      const basic = Number(emp.baseSalary);
      const allowances = Number(emp.hraAllowance) + Number(emp.otherAllowance);
      const empInc = allIncentives
        .filter((i) => i.employeeId === emp.id && i.status !== 'pending')
        .reduce((s, i) => s + Number(i.amount), 0);

      const monthAtt = allAttendance.filter(
        (a) => a.employeeId === emp.id && a.attendanceDate.startsWith(month)
      );
      const absentDays = monthAtt.filter((a) => a.status === 'absent').length;
      const halfDays = monthAtt.filter((a) => a.status === 'half_day').length;
      const unpaidLeaveDays = absentDays + halfDays * 0.5;
      const presentDays = Math.max(0, Math.round(STANDARD_WORKING_DAYS - unpaidLeaveDays));

      const fixedGross = basic + allowances;
      const perDayRate = fixedGross / STANDARD_WORKING_DAYS;
      const lopDeduction = Math.round(unpaidLeaveDays * perDayRate);
      const pfTds = Math.round(basic * 0.12);
      const deductions = pfTds + lopDeduction;
      const net = Math.max(0, fixedGross + empInc - deductions);

      const payrollNumber = `PAYROLL-${month.replace('-', '')}-${emp.employeeCode}`;
      const [slip] = await db
        .insert(hrPayroll)
        .values({
          payrollNumber,
          employeeId: emp.id,
          payMonth: month,
          basicSalary: basic.toFixed(2),
          allowances: allowances.toFixed(2),
          incentivesAmount: empInc.toFixed(2),
          deductions: deductions.toFixed(2),
          netSalary: net.toFixed(2),
          presentDays,
          status: 'processed',
        })
        .returning();
      created.push(slip);
    }

    return reply.code(201).send({ generatedCount: created.length, payroll: created });
  });

  fastify.patch('/api/hr/payroll/:id', { preHandler: [fastify.requireRole(['admin', 'finance'])] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const { status } = (request.body as { status?: string }) ?? {};
    if (Number.isNaN(id) || !status) return reply.code(400).send({ error: 'Invalid payroll status' });
    const [updated] = await db
      .update(hrPayroll)
      .set({
        status,
        paidAt: status === 'paid' ? new Date() : null,
      })
      .where(eq(hrPayroll.id, id))
      .returning();
    if (!updated) return reply.code(404).send({ error: 'Payroll record not found' });
    return { payroll: updated };
  });
}
