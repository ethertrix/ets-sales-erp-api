import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  products,
  salesPersons,
  telecallingCalls,
  telecallingLogs,
} from '../db/schema.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const createCallSchema = z.object({
  prospectName: z.string().min(2),
  companyName: z.string().min(2),
  phone: z.string().min(6),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  productId: z.coerce.number().int().positive().optional().nullable(),
  assignedToId: z.coerce.number().int().positive().optional().nullable(),
  telecallerName: z.string().min(2).optional(),
  callStatus: z
    .enum([
      'new',
      'called',
      'prospective',
      'follow_up_scheduled',
      'callback_requested',
      'converted',
      'not_interested',
      'no_answer',
    ])
    .default('new'),
  isProspective: z.boolean().default(false),
  priority: z.enum(['low', 'medium', 'high', 'hot']).default('medium'),
  nextFollowUpDate: z.string().optional().nullable(),
  nextFollowUpTime: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateCallSchema = createCallSchema.partial();

const followUpSchema = z.object({
  status: z.enum([
    'called',
    'prospective',
    'follow_up_scheduled',
    'callback_requested',
    'converted',
    'not_interested',
    'no_answer',
  ]),
  isProspective: z.boolean().optional(),
  priority: z.enum(['low', 'medium', 'high', 'hot']).optional(),
  outcomeNotes: z.string().min(2),
  nextFollowUpDate: z.string().optional().nullable(),
  nextFollowUpTime: z.string().optional().nullable(),
  callDurationSec: z.coerce.number().int().nonnegative().optional(),
  sendWhatsappFollowup: z.boolean().default(true),
});

async function ensureTelecallingSeeded() {
  const [{ value }] = await db.select({ value: count() }).from(telecallingCalls);
  if (value > 0) return;

  const [firstProd] = await db.select().from(products).limit(1);
  const [secondProd] = await db.select().from(products).offset(1).limit(1);
  const [firstRep] = await db.select().from(salesPersons).limit(1);

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const inserted = await db
    .insert(telecallingCalls)
    .values([
      {
        callNumber: 'CALL-2026-101',
        prospectName: 'Ramesh Iyer',
        companyName: 'BrightFuture Coaching',
        phone: '+91 98451 22334',
        email: 'ramesh@brightfuture.in',
        productId: firstProd?.id ?? null,
        assignedToId: firstRep?.id ?? null,
        telecallerName: firstRep?.name ?? 'Priya Nair',
        callStatus: 'prospective',
        isProspective: true,
        priority: 'hot',
        lastCallDate: today,
        nextFollowUpDate: today,
        nextFollowUpTime: '15:30',
        callDurationSec: 280,
        notes: 'Very interested in Growth Academy annual plan for 3 branches.',
      },
      {
        callNumber: 'CALL-2026-102',
        prospectName: 'Sneha Kapoor',
        companyName: 'Velvet Touch Salon',
        phone: '+91 98201 88776',
        email: 'sneha@velvettouch.in',
        productId: secondProd?.id ?? firstProd?.id ?? null,
        assignedToId: firstRep?.id ?? null,
        telecallerName: firstRep?.name ?? 'Priya Nair',
        callStatus: 'follow_up_scheduled',
        isProspective: true,
        priority: 'high',
        lastCallDate: today,
        nextFollowUpDate: tomorrow,
        nextFollowUpTime: '11:00',
        callDurationSec: 195,
        notes: 'Requested live demo link + pricing comparison.',
      },
      {
        callNumber: 'CALL-2026-103',
        prospectName: 'Vikram Desai',
        companyName: 'Desai Builders LLP',
        phone: '+91 99002 55441',
        email: 'vikram@desaibuilders.com',
        productId: firstProd?.id ?? null,
        assignedToId: firstRep?.id ?? null,
        telecallerName: 'Divya Menon',
        callStatus: 'callback_requested',
        isProspective: true,
        priority: 'medium',
        lastCallDate: today,
        nextFollowUpDate: tomorrow,
        nextFollowUpTime: '16:00',
        callDurationSec: 90,
        notes: 'Asked to call back after partner meeting.',
      },
      {
        callNumber: 'CALL-2026-104',
        prospectName: 'Manoj Tiwari',
        companyName: 'Apex Traders',
        phone: '+91 97170 44332',
        email: 'manoj@apextraders.in',
        productId: firstProd?.id ?? null,
        assignedToId: firstRep?.id ?? null,
        telecallerName: 'Divya Menon',
        callStatus: 'no_answer',
        isProspective: false,
        priority: 'low',
        lastCallDate: today,
        nextFollowUpDate: tomorrow,
        nextFollowUpTime: '10:30',
        callDurationSec: 0,
        notes: 'Line busy — retry morning slot.',
      },
    ])
    .returning();

  if (inserted.length > 0) {
    await db.insert(telecallingLogs).values({
      callId: inserted[0].id,
      status: 'prospective',
      outcomeNotes: 'Spoke with founder; confirmed budget & requested demo tomorrow.',
      followUpDate: today,
      loggedBy: firstRep?.name ?? 'Priya Nair',
    });
  }
}

export async function telecallingRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/telecalling',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      await ensureTelecallingSeeded();

      const { status, prospectiveOnly, priority, productId, followUpDue, search } =
        request.query as {
          status?: string;
          prospectiveOnly?: string;
          priority?: string;
          productId?: string;
          followUpDue?: string;
          search?: string;
        };

      const [calls, allProducts, allReps, allLogs] = await Promise.all([
        db.select().from(telecallingCalls).orderBy(desc(telecallingCalls.updatedAt)),
        db.select().from(products),
        db.select().from(salesPersons),
        db.select().from(telecallingLogs).orderBy(desc(telecallingLogs.createdAt)),
      ]);

      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      const repMap = new Map(allReps.map((r) => [r.id, r]));
      const logsByCall = new Map<number, typeof allLogs>();
      for (const lg of allLogs) {
        const list = logsByCall.get(lg.callId) ?? [];
        list.push(lg);
        logsByCall.set(lg.callId, list);
      }

      const today = new Date().toISOString().slice(0, 10);

      let enriched = calls.map((c) => ({
        ...c,
        productName: c.productId ? prodMap.get(c.productId)?.name ?? '' : '',
        assignedToName: c.assignedToId ? repMap.get(c.assignedToId)?.name ?? c.telecallerName : c.telecallerName,
        logs: logsByCall.get(c.id) ?? [],
      }));

      if (status && status !== 'all') {
        enriched = enriched.filter((c) => c.callStatus === status);
      }
      if (prospectiveOnly === 'true') {
        enriched = enriched.filter(
          (c) =>
            c.isProspective ||
            c.callStatus === 'prospective' ||
            c.callStatus === 'follow_up_scheduled' ||
            c.callStatus === 'callback_requested'
        );
      }
      if (priority && priority !== 'all') {
        enriched = enriched.filter((c) => c.priority === priority);
      }
      if (productId && productId !== 'all') {
        enriched = enriched.filter((c) => c.productId === Number(productId));
      }
      if (followUpDue === 'today') {
        enriched = enriched.filter((c) => c.nextFollowUpDate === today);
      } else if (followUpDue === 'overdue') {
        enriched = enriched.filter(
          (c) => c.nextFollowUpDate && c.nextFollowUpDate < today && c.callStatus !== 'converted' && c.callStatus !== 'not_interested'
        );
      }
      if (search && search.trim()) {
        const q = search.toLowerCase();
        enriched = enriched.filter(
          (c) =>
            c.prospectName.toLowerCase().includes(q) ||
            c.companyName.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.callNumber.toLowerCase().includes(q)
        );
      }

      const stats = {
        totalCalls: calls.length,
        prospectiveCount: calls.filter((c) => c.isProspective || c.callStatus === 'prospective').length,
        dueToday: calls.filter((c) => c.nextFollowUpDate === today).length,
        converted: calls.filter((c) => c.callStatus === 'converted').length,
      };

      return { calls: enriched, stats };
    }
  );

  fastify.post(
    '/api/telecalling',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = createCallSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid telecalling payload' });
      }
      const callNumber = `CALL-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
      const isPros =
        parsed.data.isProspective ||
        parsed.data.callStatus === 'prospective' ||
        parsed.data.callStatus === 'follow_up_scheduled';

      const [created] = await db
        .insert(telecallingCalls)
        .values({
          callNumber,
          prospectName: parsed.data.prospectName,
          companyName: parsed.data.companyName,
          phone: parsed.data.phone,
          email: parsed.data.email || null,
          productId: parsed.data.productId ?? null,
          assignedToId: parsed.data.assignedToId ?? null,
          telecallerName: parsed.data.telecallerName ?? request.user.name,
          callStatus: parsed.data.callStatus,
          isProspective: isPros,
          priority: parsed.data.priority,
          lastCallDate: new Date().toISOString().slice(0, 10),
          nextFollowUpDate: parsed.data.nextFollowUpDate || null,
          nextFollowUpTime: parsed.data.nextFollowUpTime || null,
          notes: parsed.data.notes || null,
        })
        .returning();

      return reply.code(201).send({ call: created });
    }
  );

  fastify.patch(
    '/api/telecalling/:id',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = updateCallSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) {
        return reply.code(400).send({ error: 'Invalid telecalling update' });
      }

      const [existing] = await db
        .select()
        .from(telecallingCalls)
        .where(eq(telecallingCalls.id, id))
        .limit(1);
      if (!existing) return reply.code(404).send({ error: 'Call record not found' });

      const nextStatus = parsed.data.callStatus ?? existing.callStatus;
      const autoProspective =
        parsed.data.isProspective !== undefined
          ? parsed.data.isProspective
          : nextStatus === 'prospective' || nextStatus === 'follow_up_scheduled'
            ? true
            : nextStatus === 'not_interested'
              ? false
              : existing.isProspective;

      const [updated] = await db
        .update(telecallingCalls)
        .set({
          ...parsed.data,
          email: parsed.data.email === '' ? null : parsed.data.email,
          isProspective: autoProspective,
          updatedAt: new Date(),
        })
        .where(eq(telecallingCalls.id, id))
        .returning();

      if (parsed.data.callStatus && parsed.data.callStatus !== existing.callStatus) {
        if (['prospective', 'follow_up_scheduled', 'converted'].includes(nextStatus)) {
          await sendWhatsAppNotification({
            eventType: 'telecall_followup',
            recipientRole: 'customer',
            recipientName: updated.prospectName,
            recipientPhone: updated.phone,
            referenceCode: updated.callNumber,
            message: `Hello ${updated.prospectName}, thank you for speaking with Ethertrix! Your enquiry status is now "${nextStatus.replace(/_/g, ' ')}".${updated.nextFollowUpDate ? ` Next follow-up: ${updated.nextFollowUpDate} ${updated.nextFollowUpTime ?? ''}` : ''}`,
          });
        }
      }

      return { call: updated };
    }
  );

  fastify.post(
    '/api/telecalling/:id/follow-up',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = followUpSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) {
        return reply.code(400).send({ error: 'Invalid follow-up payload' });
      }

      const [existing] = await db
        .select()
        .from(telecallingCalls)
        .where(eq(telecallingCalls.id, id))
        .limit(1);
      if (!existing) return reply.code(404).send({ error: 'Call record not found' });

      const today = new Date().toISOString().slice(0, 10);
      const isPros =
        parsed.data.isProspective !== undefined
          ? parsed.data.isProspective
          : ['prospective', 'follow_up_scheduled', 'callback_requested'].includes(parsed.data.status);

      const [updated] = await db
        .update(telecallingCalls)
        .set({
          callStatus: parsed.data.status,
          isProspective: isPros,
          priority: parsed.data.priority ?? existing.priority,
          lastCallDate: today,
          nextFollowUpDate: parsed.data.nextFollowUpDate ?? existing.nextFollowUpDate,
          nextFollowUpTime: parsed.data.nextFollowUpTime ?? existing.nextFollowUpTime,
          callDurationSec: parsed.data.callDurationSec ?? existing.callDurationSec,
          notes: parsed.data.outcomeNotes,
          updatedAt: new Date(),
        })
        .where(eq(telecallingCalls.id, id))
        .returning();

      const [log] = await db
        .insert(telecallingLogs)
        .values({
          callId: id,
          status: parsed.data.status,
          outcomeNotes: parsed.data.outcomeNotes,
          followUpDate: parsed.data.nextFollowUpDate ?? null,
          loggedBy: request.user.name,
        })
        .returning();

      if (
        parsed.data.sendWhatsappFollowup &&
        ['prospective', 'follow_up_scheduled', 'callback_requested', 'converted'].includes(parsed.data.status)
      ) {
        await sendWhatsAppNotification({
          eventType: 'telecall_followup',
          recipientRole: 'customer',
          recipientName: updated.prospectName,
          recipientPhone: updated.phone,
          referenceCode: updated.callNumber,
          message: `Hi ${updated.prospectName} (${updated.companyName}), following up from Ethertrix ERP. Notes: ${parsed.data.outcomeNotes}.${updated.nextFollowUpDate ? ` Scheduled follow-up: ${updated.nextFollowUpDate} ${updated.nextFollowUpTime ?? ''}` : ''}`,
        });
      }

      return { call: updated, log };
    }
  );

  fastify.delete(
    '/api/telecalling/:id',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(telecallingCalls).where(eq(telecallingCalls.id, id));
      return { ok: true };
    }
  );
}
