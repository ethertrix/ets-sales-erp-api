import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { subscriptions, customers, products, productPlans } from '../db/schema.js';

const updateSubSchema = z.object({
  status: z.enum(['active', 'trialing', 'past_due', 'cancelled', 'expired']).optional(),
  autoRenew: z.boolean().optional(),
  planId: z.coerce.number().int().positive().optional(),
});

export async function subscriptionRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/subscriptions',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { status } = request.query as { status?: string };
      const allSubs = await db
        .select()
        .from(subscriptions)
        .orderBy(desc(subscriptions.createdAt));

      const allCustomers = await db.select().from(customers);
      const allProducts = await db.select().from(products);
      const allPlans = await db.select().from(productPlans);

      const custMap = new Map(allCustomers.map((c) => [c.id, c]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      const planMap = new Map(allPlans.map((pl) => [pl.id, pl]));

      let enriched = allSubs.map((s) => ({
        ...s,
        customerName: custMap.get(s.customerId)?.companyName ?? 'Unknown',
        productName: prodMap.get(s.productId)?.name ?? 'Unknown',
        productCode: prodMap.get(s.productId)?.code ?? '',
        planName: planMap.get(s.planId)?.name ?? 'Unknown',
      }));

      if (status && status !== 'all') {
        enriched = enriched.filter((s) => s.status === status);
      }

      return { subscriptions: enriched };
    }
  );

  fastify.patch(
    '/api/subscriptions/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager', 'finance'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const subId = Number(id);
      const parsed = updateSubSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(subId)) {
        return reply.code(400).send({ error: 'Invalid subscription update' });
      }

      const [updated] = await db
        .update(subscriptions)
        .set(parsed.data)
        .where(eq(subscriptions.id, subId))
        .returning();

      if (!updated) {
        return reply.code(404).send({ error: 'Subscription not found' });
      }

      return { subscription: updated };
    }
  );
}
