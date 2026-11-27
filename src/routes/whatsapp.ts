import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc } from 'drizzle-orm';
import { db } from '../db/index.js';
import { whatsappNotifications } from '../db/schema.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const sendCustomSchema = z.object({
  eventType: z
    .enum([
      'payment_made',
      'sales_completed',
      'target_achieved',
      'incentive_calculated',
      'telecall_followup',
      'task_reassigned',
      'complaint_raised',
      'complaint_resolved',
      'manual_alert',
    ])
    .default('manual_alert'),
  recipientRole: z
    .enum(['customer', 'sales', 'telecaller', 'admin', 'support'])
    .default('customer'),
  recipientName: z.string().min(2),
  recipientPhone: z.string().min(6),
  message: z.string().min(4),
  referenceCode: z.string().optional().nullable(),
});

async function ensureWhatsappSeeded() {
  const [{ value }] = await db.select({ value: count() }).from(whatsappNotifications);
  if (value > 0) return;

  await db.insert(whatsappNotifications).values([
    {
      eventType: 'payment_made',
      recipientRole: 'customer',
      recipientName: 'Apex Scholars Academy',
      recipientPhone: '+919845012345',
      message:
        'Payment Confirmed! Thank you Apex Scholars Academy. Receipt PAY-2026-4001 for Rs.53,076.40 has been recorded in Ethertrix ERP.',
      channel: 'sandbox_log',
      status: 'sent',
      referenceCode: 'PAY-2026-4001',
      providerResponse: 'Recorded in Ethertrix WhatsApp Notification Queue',
    },
    {
      eventType: 'sales_completed',
      recipientRole: 'sales',
      recipientName: 'Priya Nair',
      recipientPhone: '+919845020202',
      message:
        'Deal Confirmed! Order SO-2026-1001 for Apex Scholars Academy is confirmed. Great work!',
      channel: 'sandbox_log',
      status: 'sent',
      referenceCode: 'SO-2026-1001',
      providerResponse: 'Recorded in Ethertrix WhatsApp Notification Queue',
    },
  ]);
}

export async function whatsappRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/whatsapp/notifications',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      await ensureWhatsappSeeded();
      const { eventType, recipientRole } = request.query as {
        eventType?: string;
        recipientRole?: string;
      };

      let list = await db
        .select()
        .from(whatsappNotifications)
        .orderBy(desc(whatsappNotifications.createdAt));

      if (eventType && eventType !== 'all') {
        list = list.filter((n) => n.eventType === eventType);
      }
      if (recipientRole && recipientRole !== 'all') {
        list = list.filter((n) => n.recipientRole === recipientRole);
      }

      const gatewayMode =
        process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_TOKEN
          ? 'meta_cloud_api'
          : 'sandbox_log';

      return {
        gatewayMode,
        notifications: list,
        stats: {
          total: list.length,
          customerAlerts: list.filter((n) => n.recipientRole === 'customer').length,
          staffAlerts: list.filter((n) => n.recipientRole !== 'customer').length,
        },
      };
    }
  );

  fastify.post(
    '/api/whatsapp/send',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = sendCustomSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid WhatsApp message payload' });
      }
      const record = await sendWhatsAppNotification(parsed.data);
      return reply.code(201).send({ notification: record });
    }
  );
}
