import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { invoices, customers, salesOrders, payments } from '../db/schema.js';

export async function invoiceRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/invoices',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { status } = request.query as { status?: string };
      const allInvoices = await db
        .select()
        .from(invoices)
        .orderBy(desc(invoices.createdAt));

      const allCustomers = await db.select().from(customers);
      const allOrders = await db.select().from(salesOrders);
      const custMap = new Map(allCustomers.map((c) => [c.id, c]));
      const orderMap = new Map(allOrders.map((o) => [o.id, o]));

      let enriched = allInvoices.map((inv) => ({
        ...inv,
        customer: custMap.get(inv.customerId) ?? null,
        orderNumber: orderMap.get(inv.salesOrderId)?.orderNumber ?? '',
      }));

      if (status && status !== 'all') {
        enriched = enriched.filter((inv) => inv.status === status);
      }

      return { invoices: enriched };
    }
  );

  fastify.get(
    '/api/invoices/:id',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const invoiceId = Number(id);
      if (Number.isNaN(invoiceId)) {
        return reply.code(400).send({ error: 'Invalid invoice ID' });
      }

      const [invoice] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .limit(1);

      if (!invoice) {
        return reply.code(404).send({ error: 'Invoice not found' });
      }

      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, invoice.customerId))
        .limit(1);

      const invoicePayments = await db
        .select()
        .from(payments)
        .where(eq(payments.invoiceId, invoiceId))
        .orderBy(desc(payments.paidAt));

      return { invoice, customer, payments: invoicePayments };
    }
  );
}
