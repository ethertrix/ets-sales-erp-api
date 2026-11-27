import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, count, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { erpRoles, rolePermissions, users } from '../db/schema.js';

export const ERP_MODULES = [
  { key: 'dashboard', label: 'Executive Dashboard' },
  { key: 'products', label: 'Products & Plans Catalog' },
  { key: 'crm', label: 'CRM & Lead Pipeline' },
  { key: 'telecalling', label: 'Telecalling & Follow-Ups' },
  { key: 'sales', label: 'Sales Orders & Pipeline' },
  { key: 'sales_reports', label: 'Sales Reports & Tasks' },
  { key: 'sales_team', label: 'Sales Team & Field Ops' },
  { key: 'payments', label: 'Payment Portal' },
  { key: 'invoices', label: 'Invoices & Receipts' },
  { key: 'subscriptions', label: 'Subscriptions & Renewals' },
  { key: 'customers', label: 'Customers (B2B)' },
  { key: 'support', label: 'Customer Care & Support' },
  { key: 'complaints', label: 'Complaints Desk' },
  { key: 'whatsapp', label: 'WhatsApp Notifications' },
  { key: 'hr', label: 'HR & Employer Management' },
  { key: 'rbac', label: 'RBAC & Access Matrix' },
] as const;

const ROLES = ['admin', 'sales_manager', 'finance', 'viewer'] as const;

type RoleType = (typeof ROLES)[number];

function defaultPermission(role: RoleType, moduleKey: string) {
  if (role === 'admin') {
    return { canView: true, canCreate: true, canEdit: true, canDelete: true };
  }
  if (role === 'sales_manager') {
    if (moduleKey === 'rbac') {
      return { canView: false, canCreate: false, canEdit: false, canDelete: false };
    }
    if (['products', 'sales', 'sales_team', 'customers', 'crm', 'support'].includes(moduleKey)) {
      return { canView: true, canCreate: true, canEdit: true, canDelete: false };
    }
    if (['dashboard', 'invoices', 'subscriptions', 'payments'].includes(moduleKey)) {
      return { canView: true, canCreate: true, canEdit: false, canDelete: false };
    }
    return { canView: true, canCreate: false, canEdit: false, canDelete: false };
  }
  if (role === 'finance') {
    if (moduleKey === 'rbac') {
      return { canView: false, canCreate: false, canEdit: false, canDelete: false };
    }
    if (['payments', 'invoices', 'subscriptions'].includes(moduleKey)) {
      return { canView: true, canCreate: true, canEdit: true, canDelete: false };
    }
    if (['dashboard', 'sales', 'customers', 'products'].includes(moduleKey)) {
      return { canView: true, canCreate: false, canEdit: false, canDelete: false };
    }
    return { canView: false, canCreate: false, canEdit: false, canDelete: false };
  }
  // viewer
  return {
    canView: moduleKey !== 'rbac',
    canCreate: false,
    canEdit: false,
    canDelete: false,
  };
}

const DEFAULT_ROLES = [
  { key: 'admin', name: 'Admin', description: 'Full system administration, RBAC control, HR, and finance approvals.' },
  { key: 'sales_manager', name: 'Sales Manager', description: 'Manages products, CRM leads, sales orders, and field sales targets.' },
  { key: 'finance', name: 'Finance', description: 'Handles invoice settlements, payment portal, and monthly payroll runs.' },
  { key: 'viewer', name: 'Viewer', description: 'Read-only access to dashboards and operational reports.' },
  { key: 'sales_trainer', name: 'Sales Trainer', description: 'Trains and certifies field sales reps on product demos across all 20+ products.' },
  { key: 'field_sales', name: 'Field Sales Executive', description: 'Executes daily product assignments, client demos, and field conversions.' },
  { key: 'customer_care', name: 'Customer Care Agent', description: 'Handles support tickets, customer complaints, onboarding, and chatbot escalations.' },
];

export async function ensureRolesSeeded() {
  const [{ value: roleCount }] = await db.select({ value: count() }).from(erpRoles);
  if (roleCount === 0) {
    await db.insert(erpRoles).values(DEFAULT_ROLES);
  }
}

export async function ensureRbacSeeded() {
  await ensureRolesSeeded();
  const existing = await db.select().from(rolePermissions);
  const existingKeys = new Set(existing.map((r) => `${r.role}:${r.moduleKey}`));

  const rows = [];
  for (const role of ROLES) {
    for (const mod of ERP_MODULES) {
      if (!existingKeys.has(`${role}:${mod.key}`)) {
        const perms = defaultPermission(role, mod.key);
        rows.push({
          role,
          moduleKey: mod.key,
          moduleLabel: mod.label,
          ...perms,
        });
      }
    }
  }
  if (rows.length > 0) {
    await db.insert(rolePermissions).values(rows);
  }
}

const updateMatrixSchema = z.object({
  updates: z.array(
    z.object({
      role: z.enum(ROLES),
      moduleKey: z.string().min(2),
      canView: z.boolean(),
      canCreate: z.boolean(),
      canEdit: z.boolean(),
      canDelete: z.boolean(),
    })
  ),
});

const updateUserRoleSchema = z.object({
  role: z.enum(ROLES),
});

export async function rbacRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/rbac/matrix',
    { preHandler: [fastify.authenticate] },
    async () => {
      await ensureRbacSeeded();
      const rows = await db.select().from(rolePermissions);
      return {
        roles: ROLES,
        modules: ERP_MODULES,
        permissions: rows,
      };
    }
  );

  fastify.get(
    '/api/rbac/my-permissions',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      await ensureRbacSeeded();
      const rows = await db
        .select()
        .from(rolePermissions)
        .where(eq(rolePermissions.role, request.user.role));

      const map: Record<
        string,
        { canView: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean }
      > = {};
      for (const r of rows) {
        map[r.moduleKey] = {
          canView: r.canView,
          canCreate: r.canCreate,
          canEdit: r.canEdit,
          canDelete: r.canDelete,
        };
      }
      return { role: request.user.role, permissions: map };
    }
  );

  fastify.put(
    '/api/rbac/matrix',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const parsed = updateMatrixSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid RBAC matrix payload' });
      }

      await ensureRbacSeeded();

      for (const item of parsed.data.updates) {
        // Prevent admin from locking themselves out of RBAC management
        const safeCanView =
          item.role === 'admin' && item.moduleKey === 'rbac' ? true : item.canView;
        const safeCanEdit =
          item.role === 'admin' && item.moduleKey === 'rbac' ? true : item.canEdit;

        await db
          .update(rolePermissions)
          .set({
            canView: safeCanView,
            canCreate: item.canCreate,
            canEdit: safeCanEdit,
            canDelete: item.canDelete,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(rolePermissions.role, item.role),
              eq(rolePermissions.moduleKey, item.moduleKey)
            )
          );
      }

      const rows = await db.select().from(rolePermissions);
      return { permissions: rows };
    }
  );

  fastify.get(
    '/api/rbac/users',
    { preHandler: [fastify.requireRole(['admin'])] },
    async () => {
      const allUsers = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users);
      return { users: allUsers };
    }
  );

  fastify.patch(
    '/api/rbac/users/:id/role',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const userId = Number(id);
      const parsed = updateUserRoleSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(userId)) {
        return reply.code(400).send({ error: 'Invalid role update' });
      }

      const [updated] = await db
        .update(users)
        .set({ role: parsed.data.role })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
        });

      if (!updated) {
        return reply.code(404).send({ error: 'User not found' });
      }
      return { user: updated };
    }
  );

  // Roles Master CRUD (Single source of truth for all role descriptions & multi-role employee assignment)
  fastify.get('/api/rbac/roles', { preHandler: [fastify.authenticate] }, async () => {
    await ensureRolesSeeded();
    const list = await db.select().from(erpRoles).orderBy(asc(erpRoles.id));
    return { roles: list };
  });

  fastify.post(
    '/api/rbac/roles',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const parsed = z
        .object({
          key: z.string().min(2),
          name: z.string().min(2),
          description: z.string().min(4),
        })
        .safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid role payload' });
      const [role] = await db
        .insert(erpRoles)
        .values({
          key: parsed.data.key.toLowerCase().replace(/\s+/g, '_'),
          name: parsed.data.name,
          description: parsed.data.description,
        })
        .returning();
      return reply.code(201).send({ role });
    }
  );

  fastify.patch(
    '/api/rbac/roles/:id',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = z
        .object({
          name: z.string().min(2).optional(),
          description: z.string().min(4).optional(),
        })
        .safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid role update' });
      const [role] = await db.update(erpRoles).set(parsed.data).where(eq(erpRoles.id, id)).returning();
      if (!role) return reply.code(404).send({ error: 'Role not found' });
      return { role };
    }
  );

  fastify.delete(
    '/api/rbac/roles/:id',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(erpRoles).where(eq(erpRoles.id, id));
      return { ok: true };
    }
  );
}
