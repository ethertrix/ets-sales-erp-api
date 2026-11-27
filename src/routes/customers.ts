import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { customers, salesOrders, subscriptions, payments } from '../db/schema.js';

const customerSchema = z.object({
  companyName: z.string().min(2),
  contactName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  gstin: z.string().optional().nullable(),
  billingAddress: z.string().min(4),
  city: z.string().min(2),
  state: z.string().min(2),
  country: z.string().default('India'),
  industry: z.string().min(2),
  status: z.enum(['lead', 'active', 'churned']).default('active'),
  notes: z.string().optional().nullable(),
});

export async function customerRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/customers',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { q, status } = request.query as { q?: string; status?: string };
      const allCustomers = await db
        .select()
        .from(customers)
        .orderBy(desc(customers.createdAt));

      const allPayments = await db.select().from(payments);
      const allSubs = await db.select().from(subscriptions);

      const ltvMap = new Map<number, number>();
      for (const p of allPayments) {
        if (p.status === 'completed') {
          ltvMap.set(
            p.customerId,
            (ltvMap.get(p.customerId) ?? 0) + Number(p.amount)
          );
        }
      }

      const activeSubMap = new Map<number, number>();
      for (const s of allSubs) {
        if (s.status === 'active' || s.status === 'trialing') {
          activeSubMap.set(s.customerId, (activeSubMap.get(s.customerId) ?? 0) + 1);
        }
      }

      let result = allCustomers.map((c) => ({
        ...c,
        lifetimeValue: ltvMap.get(c.id) ?? 0,
        activeSubscriptions: activeSubMap.get(c.id) ?? 0,
      }));

      if (status && status !== 'all') {
        result = result.filter((c) => c.status === status);
      }
      if (q && q.trim()) {
        const term = q.trim().toLowerCase();
        result = result.filter(
          (c) =>
            c.companyName.toLowerCase().includes(term) ||
            c.contactName.toLowerCase().includes(term) ||
            c.email.toLowerCase().includes(term) ||
            c.city.toLowerCase().includes(term) ||
            c.industry.toLowerCase().includes(term)
        );
      }

      return { customers: result };
    }
  );

  fastify.get(
    '/api/customers/:id',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const customerId = Number(id);
      if (Number.isNaN(customerId)) {
        return reply.code(400).send({ error: 'Invalid customer ID' });
      }

      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);

      if (!customer) {
        return reply.code(404).send({ error: 'Customer not found' });
      }

      const orders = await db
        .select()
        .from(salesOrders)
        .where(eq(salesOrders.customerId, customerId))
        .orderBy(desc(salesOrders.createdAt));

      const subs = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.customerId, customerId));

      return { customer, orders, subscriptions: subs };
    }
  );

  fastify.post(
    '/api/customers',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = customerSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: 'Invalid customer payload', details: parsed.error.flatten() });
      }

      const [created] = await db
        .insert(customers)
        .values(parsed.data)
        .returning();

      return reply.code(201).send({ customer: created });
    }
  );

  fastify.patch(
    '/api/customers/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const customerId = Number(id);
      const parsed = customerSchema.partial().safeParse(request.body);
      if (!parsed.success || Number.isNaN(customerId)) {
        return reply.code(400).send({ error: 'Invalid customer update payload' });
      }

      const [updated] = await db
        .update(customers)
        .set(parsed.data)
        .where(eq(customers.id, customerId))
        .returning();

      if (!updated) {
        return reply.code(404).send({ error: 'Customer not found' });
      }

      return { customer: updated };
    }
  );

  fastify.delete(
    '/api/customers/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const customerId = Number((request.params as { id: string }).id);
      if (Number.isNaN(customerId)) return reply.code(400).send({ error: 'Invalid customer ID' });
      try {
        await db.delete(customers).where(eq(customers.id, customerId));
        return { ok: true };
      } catch {
        return reply.code(409).send({ error: 'Cannot delete customer with existing sales orders or invoices' });
      }
    }
  );
}
