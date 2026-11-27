import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  payments,
  invoices,
  salesOrders,
  customers,
  subscriptions,
} from '../db/schema.js';
import { ensurePermanentCustomerAccount } from './portal.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const createPaymentSchema = z.object({
  invoiceId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive(),
  method: z.enum(['upi', 'card', 'netbanking', 'bank_transfer', 'wallet']),
  gatewayRef: z.string().min(3).optional(),
  notes: z.string().optional().nullable(),
});

export async function paymentRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/payments',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { method, status } = request.query as { method?: string; status?: string };
      const allPayments = await db
        .select()
        .from(payments)
        .orderBy(desc(payments.paidAt));

      const allCustomers = await db.select().from(customers);
      const allInvoices = await db.select().from(invoices);
      const custMap = new Map(allCustomers.map((c) => [c.id, c]));
      const invMap = new Map(allInvoices.map((i) => [i.id, i]));

      let enriched = allPayments.map((p) => ({
        ...p,
        customerName: custMap.get(p.customerId)?.companyName ?? 'Unknown',
        invoiceNumber: invMap.get(p.invoiceId)?.invoiceNumber ?? '',
      }));

      if (method && method !== 'all') {
        enriched = enriched.filter((p) => p.method === method);
      }
      if (status && status !== 'all') {
        enriched = enriched.filter((p) => p.status === status);
      }

      return { payments: enriched };
    }
  );

  fastify.post(
    '/api/payments',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager', 'finance'])] },
    async (request, reply) => {
      const parsed = createPaymentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid payment payload',
          details: parsed.error.flatten(),
        });
      }

      const [invoice] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, parsed.data.invoiceId))
        .limit(1);

      if (!invoice) {
        return reply.code(404).send({ error: 'Invoice not found' });
      }

      const remaining = Number(invoice.totalAmount) - Number(invoice.paidAmount);
      if (remaining <= 0) {
        return reply.code(400).send({ error: 'Invoice is already fully paid' });
      }

      const payAmount = Math.min(parsed.data.amount, remaining);
      const newPaid = Number(invoice.paidAmount) + payAmount;
      const isFullyPaid = newPaid >= Number(invoice.totalAmount) - 0.01;

      const payNum = `PAY-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
      const gatewayRef =
        parsed.data.gatewayRef?.trim() ||
        `TXN-${parsed.data.method.toUpperCase()}-${Date.now().toString().slice(-6)}`;

      const result = await db.transaction(async (tx) => {
        const [payment] = await tx
          .insert(payments)
          .values({
            paymentNumber: payNum,
            invoiceId: invoice.id,
            salesOrderId: invoice.salesOrderId,
            customerId: invoice.customerId,
            amount: payAmount.toFixed(2),
            method: parsed.data.method,
            gatewayRef,
            status: 'completed',
            paidAt: new Date(),
            recordedById: request.user.id,
            notes: parsed.data.notes ?? null,
          })
          .returning();

        const [updatedInvoice] = await tx
          .update(invoices)
          .set({
            paidAmount: newPaid.toFixed(2),
            status: isFullyPaid ? 'paid' : 'partial',
          })
          .where(eq(invoices.id, invoice.id))
          .returning();

        await tx
          .update(salesOrders)
          .set({
            paidAmount: newPaid.toFixed(2),
            paymentStatus: isFullyPaid ? 'paid' : 'partial',
            updatedAt: new Date(),
          })
          .where(eq(salesOrders.id, invoice.salesOrderId));

        // Activate subscriptions linked to this sales order once payment is received
        await tx
          .update(subscriptions)
          .set({ status: 'active' })
          .where(eq(subscriptions.salesOrderId, invoice.salesOrderId));

        return { payment, invoice: updatedInvoice };
      });

      // Auto-provision permanent customer portal login upon purchase payment
      await ensurePermanentCustomerAccount(invoice.customerId).catch(() => {});

      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, invoice.customerId))
        .limit(1);
      if (cust) {
        await sendWhatsAppNotification({
          eventType: 'payment_made',
          recipientRole: 'customer',
          recipientName: cust.contactName || cust.companyName,
          recipientPhone: cust.phone,
          referenceCode: payNum,
          message: `Payment Received! Thank you ${cust.companyName}. Receipt ${payNum} for Rs.${payAmount.toLocaleString('en-IN')} (${parsed.data.method.toUpperCase()}) against invoice ${invoice.invoiceNumber} is confirmed.`,
        });
      }

      return reply.code(201).send(result);
    }
  );
}
