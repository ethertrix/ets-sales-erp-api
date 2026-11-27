import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  salesOrders,
  salesOrderItems,
  customers,
  products,
  productPlans,
  invoices,
  subscriptions,
} from '../db/schema.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const orderItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  planId: z.coerce.number().int().positive(),
  billingCycle: z.enum(['monthly', 'quarterly', 'annual']).default('annual'),
  quantity: z.coerce.number().int().positive().default(1),
});

const createSaleSchema = z.object({
  customerId: z.coerce.number().int().positive(),
  stage: z.enum(['lead', 'quote', 'negotiation', 'confirmed']).default('quote'),
  discountAmount: z.coerce.number().nonnegative().default(0),
  taxRate: z.coerce.number().nonnegative().max(100).default(18),
  notes: z.string().optional().nullable(),
  items: z.array(orderItemSchema).min(1),
});

const updateStageSchema = z.object({
  stage: z.enum(['lead', 'quote', 'negotiation', 'confirmed', 'cancelled']),
});

function addCycleMonths(date: Date, cycle: 'monthly' | 'quarterly' | 'annual'): Date {
  const next = new Date(date);
  if (cycle === 'monthly') next.setMonth(next.getMonth() + 1);
  else if (cycle === 'quarterly') next.setMonth(next.getMonth() + 3);
  else next.setFullYear(next.getFullYear() + 1);
  return next;
}

export async function salesRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/sales',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { stage, paymentStatus } = request.query as {
        stage?: string;
        paymentStatus?: string;
      };

      const orders = await db
        .select()
        .from(salesOrders)
        .orderBy(desc(salesOrders.createdAt));

      const allCustomers = await db.select().from(customers);
      const customerMap = new Map(allCustomers.map((c) => [c.id, c]));

      const allItems = await db.select().from(salesOrderItems);
      const allProducts = await db.select().from(products);
      const allPlans = await db.select().from(productPlans);
      const productMap = new Map(allProducts.map((p) => [p.id, p]));
      const planMap = new Map(allPlans.map((pl) => [pl.id, pl]));

      const itemsByOrder = new Map<number, Array<Record<string, unknown>>>();
      for (const item of allItems) {
        const list = itemsByOrder.get(item.salesOrderId) ?? [];
        list.push({
          ...item,
          productName: productMap.get(item.productId)?.name ?? 'Unknown Product',
          productCode: productMap.get(item.productId)?.code ?? '',
          planName: planMap.get(item.planId)?.name ?? 'Unknown Plan',
        });
        itemsByOrder.set(item.salesOrderId, list);
      }

      let enriched = orders.map((o) => ({
        ...o,
        customer: customerMap.get(o.customerId) ?? null,
        items: itemsByOrder.get(o.id) ?? [],
      }));

      if (stage && stage !== 'all') {
        enriched = enriched.filter((o) => o.stage === stage);
      }
      if (paymentStatus && paymentStatus !== 'all') {
        enriched = enriched.filter((o) => o.paymentStatus === paymentStatus);
      }

      return { sales: enriched };
    }
  );

  fastify.post(
    '/api/sales',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = createSaleSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid sales order payload',
          details: parsed.error.flatten(),
        });
      }

      const planIds = parsed.data.items.map((i) => i.planId);
      const fetchedPlans = await db
        .select()
        .from(productPlans)
        .where(inArray(productPlans.id, planIds));
      const planMap = new Map(fetchedPlans.map((p) => [p.id, p]));

      let subtotal = 0;
      const computedItems: Array<{
        productId: number;
        planId: number;
        billingCycle: 'monthly' | 'quarterly' | 'annual';
        quantity: number;
        unitPrice: string;
        setupFee: string;
        lineTotal: string;
      }> = [];

      for (const item of parsed.data.items) {
        const plan = planMap.get(item.planId);
        if (!plan || plan.productId !== item.productId) {
          return reply.code(400).send({
            error: `Plan ${item.planId} does not belong to product ${item.productId}`,
          });
        }

        const unitPrice =
          item.billingCycle === 'monthly'
            ? Number(plan.monthlyPrice)
            : item.billingCycle === 'quarterly'
              ? Number(plan.quarterlyPrice)
              : Number(plan.annualPrice);

        const setupFee = Number(plan.setupFee);
        const lineTotal = unitPrice * item.quantity + setupFee;
        subtotal += lineTotal;

        computedItems.push({
          productId: item.productId,
          planId: item.planId,
          billingCycle: item.billingCycle,
          quantity: item.quantity,
          unitPrice: unitPrice.toFixed(2),
          setupFee: setupFee.toFixed(2),
          lineTotal: lineTotal.toFixed(2),
        });
      }

      const discount = Math.min(parsed.data.discountAmount, subtotal);
      const taxable = Math.max(0, subtotal - discount);
      const taxAmount = (taxable * parsed.data.taxRate) / 100;
      const totalAmount = taxable + taxAmount;

      const suffix = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `SO-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${suffix}`;

      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .insert(salesOrders)
          .values({
            orderNumber,
            customerId: parsed.data.customerId,
            salesRepId: request.user.id,
            stage: parsed.data.stage,
            subtotal: subtotal.toFixed(2),
            discountAmount: discount.toFixed(2),
            taxRate: parsed.data.taxRate.toFixed(2),
            taxAmount: taxAmount.toFixed(2),
            totalAmount: totalAmount.toFixed(2),
            paidAmount: '0.00',
            paymentStatus: 'unpaid',
            notes: parsed.data.notes ?? null,
            validUntil: addCycleMonths(new Date(), 'monthly'),
            closedAt: parsed.data.stage === 'confirmed' ? new Date() : null,
          })
          .returning();

        for (const item of computedItems) {
          await tx.insert(salesOrderItems).values({
            salesOrderId: order.id,
            ...item,
          });
        }

        let createdInvoice = null;
        if (parsed.data.stage === 'confirmed') {
          const invNum = `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + 15);

          const [inv] = await tx
            .insert(invoices)
            .values({
              invoiceNumber: invNum,
              salesOrderId: order.id,
              customerId: order.customerId,
              dueDate,
              subtotal: order.subtotal,
              discountAmount: order.discountAmount,
              taxAmount: order.taxAmount,
              totalAmount: order.totalAmount,
              paidAmount: '0.00',
              status: 'issued',
            })
            .returning();
          createdInvoice = inv;

          for (const item of computedItems) {
            const subNum = `SUB-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(100 + Math.random() * 899)}`;
            await tx.insert(subscriptions).values({
              subscriptionNumber: subNum,
              customerId: order.customerId,
              productId: item.productId,
              planId: item.planId,
              salesOrderId: order.id,
              billingCycle: item.billingCycle,
              unitPrice: item.unitPrice,
              seats: item.quantity,
              status: 'trialing',
              startDate: new Date(),
              currentPeriodEnd: addCycleMonths(new Date(), item.billingCycle),
              autoRenew: true,
            });
          }
        }

        return { order, invoice: createdInvoice };
      });

      return reply.code(201).send(result);
    }
  );

  fastify.patch(
    '/api/sales/:id/stage',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const orderId = Number(id);
      const parsed = updateStageSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(orderId)) {
        return reply.code(400).send({ error: 'Invalid stage payload' });
      }

      const [existing] = await db
        .select()
        .from(salesOrders)
        .where(eq(salesOrders.id, orderId))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: 'Sales order not found' });
      }

      const updated = await db.transaction(async (tx) => {
        const [order] = await tx
          .update(salesOrders)
          .set({
            stage: parsed.data.stage,
            closedAt: parsed.data.stage === 'confirmed' ? new Date() : existing.closedAt,
            updatedAt: new Date(),
          })
          .where(eq(salesOrders.id, orderId))
          .returning();

        // When confirming a quote/negotiation, auto-generate Invoice & Subscriptions if none exist yet
        if (parsed.data.stage === 'confirmed' && existing.stage !== 'confirmed') {
          const existingInvoices = await tx
            .select()
            .from(invoices)
            .where(eq(invoices.salesOrderId, orderId));

          if (existingInvoices.length === 0) {
            const invNum = `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
            const dueDate = new Date();
            dueDate.setDate(dueDate.getDate() + 15);

            await tx.insert(invoices).values({
              invoiceNumber: invNum,
              salesOrderId: order.id,
              customerId: order.customerId,
              dueDate,
              subtotal: order.subtotal,
              discountAmount: order.discountAmount,
              taxAmount: order.taxAmount,
              totalAmount: order.totalAmount,
              paidAmount: order.paidAmount,
              status: 'issued',
            });

            const items = await tx
              .select()
              .from(salesOrderItems)
              .where(eq(salesOrderItems.salesOrderId, order.id));

            for (const item of items) {
              const subNum = `SUB-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(100 + Math.random() * 899)}`;
              await tx.insert(subscriptions).values({
                subscriptionNumber: subNum,
                customerId: order.customerId,
                productId: item.productId,
                planId: item.planId,
                salesOrderId: order.id,
                billingCycle: item.billingCycle,
                unitPrice: item.unitPrice,
                seats: item.quantity,
                status: 'trialing',
                startDate: new Date(),
                currentPeriodEnd: addCycleMonths(new Date(), item.billingCycle),
                autoRenew: true,
              });
            }
          }
        }

        return order;
      });

      if (parsed.data.stage === 'confirmed') {
        const [cust] = await db
          .select()
          .from(customers)
          .where(eq(customers.id, updated.customerId))
          .limit(1);
        if (cust) {
          await sendWhatsAppNotification({
            eventType: 'sales_completed',
            recipientRole: 'customer',
            recipientName: cust.contactName || cust.companyName,
            recipientPhone: cust.phone,
            referenceCode: updated.orderNumber,
            message: `Order Confirmed! Dear ${cust.companyName}, your Ethertrix ERP order ${updated.orderNumber} (Rs.${Number(updated.totalAmount).toLocaleString('en-IN')}) is confirmed and your invoice & subscription have been activated.`,
          });
        }
      }

      return { order: updated };
    }
  );

  fastify.patch(
    '/api/sales/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const orderId = Number((request.params as { id: string }).id);
      const body = z
        .object({
          stage: z.enum(['lead', 'quote', 'negotiation', 'confirmed', 'cancelled']).optional(),
          discountAmount: z.coerce.number().nonnegative().optional(),
          taxRate: z.coerce.number().nonnegative().max(100).optional(),
          notes: z.string().optional().nullable(),
        })
        .safeParse(request.body);

      if (!body.success || Number.isNaN(orderId)) {
        return reply.code(400).send({ error: 'Invalid sales order update' });
      }

      const [existing] = await db
        .select()
        .from(salesOrders)
        .where(eq(salesOrders.id, orderId))
        .limit(1);
      if (!existing) return reply.code(404).send({ error: 'Sales order not found' });

      const subtotal = Number(existing.subtotal);
      const discount = Math.min(
        body.data.discountAmount ?? Number(existing.discountAmount),
        subtotal
      );
      const taxRate = body.data.taxRate ?? Number(existing.taxRate);
      const taxable = Math.max(0, subtotal - discount);
      const taxAmount = (taxable * taxRate) / 100;
      const totalAmount = taxable + taxAmount;

      const [updated] = await db
        .update(salesOrders)
        .set({
          stage: body.data.stage ?? existing.stage,
          discountAmount: discount.toFixed(2),
          taxRate: taxRate.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          notes: body.data.notes !== undefined ? body.data.notes : existing.notes,
          updatedAt: new Date(),
        })
        .where(eq(salesOrders.id, orderId))
        .returning();

      return { order: updated };
    }
  );

  fastify.delete(
    '/api/sales/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const orderId = Number((request.params as { id: string }).id);
      if (Number.isNaN(orderId)) return reply.code(400).send({ error: 'Invalid order ID' });
      try {
        await db.delete(salesOrders).where(eq(salesOrders.id, orderId));
        return { ok: true };
      } catch {
        return reply.code(409).send({ error: 'Cannot delete order that has issued invoices or payments; mark as cancelled instead.' });
      }
    }
  );
}
