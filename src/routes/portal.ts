import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  customerAccounts,
  customerTempLogins,
  customers,
  demoRequests,
  invoices,
  payments,
  productInquiries,
  products,
  productPlans,
  salesOrders,
  subscriptions,
  supportTickets,
} from '../db/schema.js';

const createTempLoginSchema = z.object({
  customerId: z.coerce.number().int().positive().optional().nullable(),
  contactName: z.string().min(2),
  companyName: z.string().min(2),
  email: z.string().email(),
  interestedProductIds: z.array(z.coerce.number().int().positive()).default([]),
  durationHours: z.coerce.number().int().min(1).max(720).default(24),
});

const publicInquirySchema = z.object({
  senderName: z.string().min(2),
  senderEmail: z.string().email(),
  senderPhone: z.string().min(6),
  companyName: z.string().min(2),
  productId: z.coerce.number().int().positive().optional().nullable(),
  planId: z.coerce.number().int().positive().optional().nullable(),
  targetTeam: z.enum(['admin', 'sales', 'customer_care']).default('sales'),
  message: z.string().min(4),
  source: z.enum(['open_showcase', 'temp_portal']).default('open_showcase'),
});

export async function ensurePermanentCustomerAccount(customerId: number) {
  const existing = await db
    .select()
    .from(customerAccounts)
    .where(eq(customerAccounts.customerId, customerId))
    .limit(1);
  if (existing.length > 0) return existing[0];

  const [cust] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);
  if (!cust) return null;

  const passwordHash = await bcrypt.hash('Customer@123', 10);
  const [created] = await db
    .insert(customerAccounts)
    .values({
      customerId: cust.id,
      email: cust.email.toLowerCase(),
      passwordHash,
      isActive: true,
    })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}

export async function portalRoutes(fastify: FastifyInstance) {
  // Public: Verify temporary customer access code (valid 24h ONLY after Admin approval)
  fastify.post('/api/auth/customer-temp-login', async (request, reply) => {
    const { accessCode } = (request.body as { accessCode?: string }) ?? {};
    if (!accessCode || !accessCode.trim()) {
      return reply.code(400).send({ error: 'Access code is required' });
    }

    const [record] = await db
      .select()
      .from(customerTempLogins)
      .where(eq(customerTempLogins.accessCode, accessCode.trim().toUpperCase()))
      .limit(1);

    if (!record) {
      return reply.code(404).send({ error: 'Invalid temporary access code' });
    }
    if (record.approvalStatus === 'pending_approval') {
      return reply.code(403).send({ error: 'This demo login is awaiting Admin approval before it becomes active.' });
    }
    if (record.approvalStatus === 'rejected') {
      return reply.code(403).send({ error: 'This demo login request was rejected by Admin.' });
    }
    if (record.isRevoked) {
      return reply.code(403).send({ error: 'This temporary access code has been revoked by Admin' });
    }
    if (!record.expiresAt || new Date(record.expiresAt).getTime() < Date.now()) {
      return reply.code(403).send({ error: 'This 24-hour temporary demo login has expired' });
    }

    const interestedIds = record.interestedProductIds ?? [];
    const matchedProducts =
      interestedIds.length > 0
        ? await db.select().from(products).where(inArray(products.id, interestedIds))
        : await db.select().from(products);

    const allPlans = await db.select().from(productPlans);
    const enrichedProducts = matchedProducts.map((p) => ({
      ...p,
      plans: allPlans.filter((pl) => pl.productId === p.id),
    }));

    return {
      session: {
        type: 'demo',
        contactName: record.contactName,
        companyName: record.companyName,
        email: record.email,
        expiresAt: record.expiresAt,
        accessCode: record.accessCode,
        interestedProductIds: interestedIds,
        products: enrichedProducts,
      },
    };
  });

  // Public: Permanent Customer Login (always valid after product purchase)
  fastify.post('/api/auth/customer-login', async (request, reply) => {
    const { email, password } = (request.body as { email?: string; password?: string }) ?? {};
    if (!email || !password) {
      return reply.code(400).send({ error: 'Email and password are required' });
    }

    const [acct] = await db
      .select()
      .from(customerAccounts)
      .where(eq(customerAccounts.email, email.trim().toLowerCase()))
      .limit(1);

    if (!acct || !acct.isActive) {
      return reply.code(401).send({ error: 'Invalid customer credentials' });
    }

    const ok = await bcrypt.compare(password, acct.passwordHash);
    if (!ok) {
      return reply.code(401).send({ error: 'Invalid customer credentials' });
    }

    const [cust] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, acct.customerId))
      .limit(1);

    const token = fastify.jwt.sign({
      id: acct.customerId,
      email: acct.email,
      name: cust?.contactName ?? acct.email,
      role: 'viewer',
    });

    return {
      token,
      customer: cust,
    };
  });

  // Customer Portal: Self-service dashboard for purchased products, payments, invoices & support
  fastify.get(
    '/api/customer-portal/me',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const email = request.user.email.toLowerCase();
      const [acct] = await db
        .select()
        .from(customerAccounts)
        .where(eq(customerAccounts.email, email))
        .limit(1);

      if (!acct) {
        return reply.code(404).send({ error: 'Customer portal account not found' });
      }

      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, acct.customerId))
        .limit(1);

      const [orders, subs, invs, pays, tickets, allProds, allPlans] = await Promise.all([
        db.select().from(salesOrders).where(eq(salesOrders.customerId, acct.customerId)).orderBy(desc(salesOrders.createdAt)),
        db.select().from(subscriptions).where(eq(subscriptions.customerId, acct.customerId)).orderBy(desc(subscriptions.createdAt)),
        db.select().from(invoices).where(eq(invoices.customerId, acct.customerId)).orderBy(desc(invoices.createdAt)),
        db.select().from(payments).where(eq(payments.customerId, acct.customerId)).orderBy(desc(payments.paidAt)),
        db.select().from(supportTickets).where(eq(supportTickets.customerId, acct.customerId)).orderBy(desc(supportTickets.createdAt)),
        db.select().from(products),
        db.select().from(productPlans),
      ]);

      const prodMap = new Map(allProds.map((p) => [p.id, p]));
      const planMap = new Map(allPlans.map((pl) => [pl.id, pl]));

      return {
        customer: cust,
        orders,
        subscriptions: subs.map((s) => ({
          ...s,
          productName: prodMap.get(s.productId)?.name ?? 'Product',
          planName: planMap.get(s.planId)?.name ?? 'Plan',
          demoUrl: planMap.get(s.planId)?.demoUrl ?? null,
          demoVideoUrl: planMap.get(s.planId)?.demoVideoUrl ?? null,
          liveProjects: planMap.get(s.planId)?.liveProjects ?? [],
        })),
        invoices: invs,
        payments: pays,
        tickets,
      };
    }
  );

  fastify.post(
    '/api/customer-portal/tickets',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const email = request.user.email.toLowerCase();
      const [acct] = await db
        .select()
        .from(customerAccounts)
        .where(eq(customerAccounts.email, email))
        .limit(1);
      if (!acct) return reply.code(404).send({ error: 'Customer account not found' });

      const parsed = z
        .object({
          subject: z.string().min(3),
          description: z.string().min(4),
          category: z.enum(['complaint', 'bug', 'billing', 'onboarding', 'feature_request']).default('complaint'),
          priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
        })
        .safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid ticket payload' });

      const ticketNumber = `TKT-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const [ticket] = await db
        .insert(supportTickets)
        .values({
          ...parsed.data,
          ticketNumber,
          customerId: acct.customerId,
          status: 'open',
        })
        .returning();

      return reply.code(201).send({ ticket });
    }
  );

  // Public: Send product interest message to Admin / Sales / Customer Care
  fastify.post('/api/public/inquiries', async (request, reply) => {
    const parsed = publicInquirySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Please fill in all required inquiry fields',
        details: parsed.error.flatten(),
      });
    }

    const inquiryNumber = `INQ-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const [inquiry] = await db
      .insert(productInquiries)
      .values({
        ...parsed.data,
        inquiryNumber,
        status: 'new',
      })
      .returning();

    return reply.code(201).send({ inquiry });
  });

  // Authenticated: Manage Temporary Customer Logins (Sales creates -> Admin approves -> 24h valid)
  fastify.get(
    '/api/portal/temp-logins',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async () => {
      const [list, allProds] = await Promise.all([
        db.select().from(customerTempLogins).orderBy(desc(customerTempLogins.createdAt)),
        db.select().from(products),
      ]);
      const prodMap = new Map(allProds.map((p) => [p.id, p.name]));

      const now = Date.now();
      return {
        tempLogins: list.map((l) => ({
          ...l,
          interestedProductNames: (l.interestedProductIds ?? []).map((id) => prodMap.get(id) ?? `#${id}`),
          computedStatus:
            l.approvalStatus === 'pending_approval'
              ? 'pending_approval'
              : l.approvalStatus === 'rejected'
                ? 'rejected'
                : l.isRevoked
                  ? 'revoked'
                  : !l.expiresAt || new Date(l.expiresAt).getTime() < now
                    ? 'expired'
                    : 'active',
        })),
      };
    }
  );

  fastify.post(
    '/api/portal/temp-logins',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = createTempLoginSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid temporary login payload' });

      const accessCode = `CUST-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const isAdmin = request.user.role === 'admin';
      const now = new Date();
      const expiresAt = isAdmin
        ? new Date(now.getTime() + parsed.data.durationHours * 3600 * 1000)
        : null;

      const [created] = await db
        .insert(customerTempLogins)
        .values({
          ...parsed.data,
          accessCode,
          approvalStatus: isAdmin ? 'approved' : 'pending_approval',
          approvedById: isAdmin ? request.user.id : null,
          approvedAt: isAdmin ? now : null,
          expiresAt,
          createdById: request.user.id,
        })
        .returning();

      return reply.code(201).send({ tempLogin: created });
    }
  );

  fastify.patch(
    '/api/portal/temp-logins/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const { isRevoked, extendHours, approvalStatus } = (request.body as {
        isRevoked?: boolean;
        extendHours?: number;
        approvalStatus?: 'approved' | 'rejected';
      }) ?? {};
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });

      const [existing] = await db
        .select()
        .from(customerTempLogins)
        .where(eq(customerTempLogins.id, id))
        .limit(1);
      if (!existing) return reply.code(404).send({ error: 'Temp login not found' });

      const patch: Record<string, unknown> = {};
      if (approvalStatus) {
        if (request.user.role !== 'admin') {
          return reply.code(403).send({ error: 'Only Admin can approve or reject customer demo logins' });
        }
        patch.approvalStatus = approvalStatus;
        patch.approvedById = request.user.id;
        patch.approvedAt = new Date();
        if (approvalStatus === 'approved') {
          patch.expiresAt = new Date(Date.now() + (extendHours ?? existing.durationHours ?? 24) * 3600 * 1000);
          patch.isRevoked = false;
        }
      }
      if (isRevoked !== undefined) patch.isRevoked = isRevoked;
      if (extendHours && extendHours > 0 && !approvalStatus) {
        patch.expiresAt = new Date(Date.now() + extendHours * 3600 * 1000);
        patch.isRevoked = false;
      }

      const [updated] = await db
        .update(customerTempLogins)
        .set(patch)
        .where(eq(customerTempLogins.id, id))
        .returning();

      return { tempLogin: updated };
    }
  );

  // Permanent Customer Accounts (Admin / Sales can also issue manually)
  fastify.get(
    '/api/portal/customer-accounts',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async () => {
      const [accts, allCust] = await Promise.all([
        db.select({ id: customerAccounts.id, customerId: customerAccounts.customerId, email: customerAccounts.email, isActive: customerAccounts.isActive, createdAt: customerAccounts.createdAt }).from(customerAccounts),
        db.select().from(customers),
      ]);
      const custMap = new Map(allCust.map((c) => [c.id, c.companyName]));
      return {
        accounts: accts.map((a) => ({
          ...a,
          companyName: custMap.get(a.customerId) ?? 'Unknown',
        })),
      };
    }
  );

  fastify.post(
    '/api/portal/customer-accounts',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = z
        .object({
          customerId: z.coerce.number().int().positive(),
          password: z.string().min(6).default('Customer@123'),
        })
        .safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid customer account payload' });

      const [cust] = await db.select().from(customers).where(eq(customers.id, parsed.data.customerId)).limit(1);
      if (!cust) return reply.code(404).send({ error: 'Customer not found' });

      const passwordHash = await bcrypt.hash(parsed.data.password, 10);
      const existing = await db.select().from(customerAccounts).where(eq(customerAccounts.customerId, cust.id)).limit(1);

      if (existing.length > 0) {
        const [updated] = await db
          .update(customerAccounts)
          .set({ passwordHash, isActive: true })
          .where(eq(customerAccounts.id, existing[0].id))
          .returning({ id: customerAccounts.id, customerId: customerAccounts.customerId, email: customerAccounts.email, isActive: customerAccounts.isActive });
        return { account: updated };
      }

      const [created] = await db
        .insert(customerAccounts)
        .values({ customerId: cust.id, email: cust.email.toLowerCase(), passwordHash, isActive: true })
        .returning({ id: customerAccounts.id, customerId: customerAccounts.customerId, email: customerAccounts.email, isActive: customerAccounts.isActive });
      return reply.code(201).send({ account: created });
    }
  );

  // Authenticated: View & Update Product Inquiries
  fastify.get(
    '/api/inquiries',
    { preHandler: [fastify.authenticate] },
    async () => {
      const [list, allProds, allPlans] = await Promise.all([
        db.select().from(productInquiries).orderBy(desc(productInquiries.createdAt)),
        db.select().from(products),
        db.select().from(productPlans),
      ]);
      const prodMap = new Map(allProds.map((p) => [p.id, p.name]));
      const planMap = new Map(allPlans.map((pl) => [pl.id, pl.name]));

      return {
        inquiries: list.map((i) => ({
          ...i,
          productName: i.productId ? prodMap.get(i.productId) ?? 'General' : 'General',
          planName: i.planId ? planMap.get(i.planId) ?? '' : '',
        })),
      };
    }
  );

  fastify.patch(
    '/api/inquiries/:id',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const { status } = (request.body as { status?: string }) ?? {};
      if (Number.isNaN(id) || !status) return reply.code(400).send({ error: 'Invalid inquiry status' });
      const [updated] = await db
        .update(productInquiries)
        .set({ status })
        .where(eq(productInquiries.id, id))
        .returning();
      return { inquiry: updated };
    }
  );

  // Public: Request On-Demand Demo Link
  fastify.post('/api/public/demo-requests', async (request, reply) => {
    const parsed = z
      .object({
        requesterName: z.string().min(2),
        requesterEmail: z.string().email(),
        requesterPhone: z.string().min(6),
        companyName: z.string().min(2),
        productId: z.coerce.number().int().positive().optional().nullable(),
        planId: z.coerce.number().int().positive().optional().nullable(),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid demo request payload' });

    const requestNumber = `DEMO-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const [reqRow] = await db
      .insert(demoRequests)
      .values({ ...parsed.data, requestNumber, status: 'pending' })
      .returning();

    return reply.code(201).send({ demoRequest: reqRow });
  });

  // Admin / Sales: Manage On-Demand Demo Requests
  fastify.get(
    '/api/demo-requests',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async () => {
      const [list, allProds, allPlans] = await Promise.all([
        db.select().from(demoRequests).orderBy(desc(demoRequests.createdAt)),
        db.select().from(products),
        db.select().from(productPlans),
      ]);
      const prodMap = new Map(allProds.map((p) => [p.id, p.name]));
      const planMap = new Map(allPlans.map((pl) => [pl.id, pl]));
      return {
        demoRequests: list.map((d) => ({
          ...d,
          productName: d.productId ? prodMap.get(d.productId) ?? 'General' : 'General',
          planName: d.planId ? planMap.get(d.planId)?.name ?? '' : '',
          defaultDemoUrl: d.planId ? planMap.get(d.planId)?.demoUrl ?? '' : '',
        })),
      };
    }
  );

  fastify.patch(
    '/api/demo-requests/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = z
        .object({
          status: z.enum(['pending', 'approved', 'rejected']),
          sharedDemoUrl: z.string().optional().nullable(),
          durationHours: z.coerce.number().int().min(1).max(720).optional(),
          adminNotes: z.string().optional().nullable(),
        })
        .safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid demo request update' });

      const accessExpiresAt =
        parsed.data.status === 'approved'
          ? new Date(Date.now() + (parsed.data.durationHours ?? 24) * 3600 * 1000)
          : null;

      const [updated] = await db
        .update(demoRequests)
        .set({
          status: parsed.data.status,
          sharedDemoUrl: parsed.data.sharedDemoUrl ?? null,
          accessExpiresAt,
          adminNotes: parsed.data.adminNotes ?? null,
        })
        .where(eq(demoRequests.id, id))
        .returning();

      return { demoRequest: updated };
    }
  );
}
