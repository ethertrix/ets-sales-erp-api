import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  crmLeads,
  crmActivities,
  products,
  salesPersons,
  customers,
} from '../db/schema.js';

const leadSchema = z.object({
  name: z.string().min(2),
  company: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  source: z.enum(['website', 'referral', 'field_visit', 'campaign', 'cold_call']).default('website'),
  interestedProductId: z.coerce.number().int().positive().optional().nullable(),
  estimatedValue: z.coerce.number().nonnegative().default(0),
  stage: z.enum(['new', 'contacted', 'qualified', 'proposal', 'won', 'lost']).default('new'),
  assignedToId: z.coerce.number().int().positive().optional().nullable(),
  nextFollowUp: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const activitySchema = z.object({
  type: z.enum(['call', 'email', 'meeting', 'demo', 'note']).default('call'),
  summary: z.string().min(2),
  activityDate: z.string().min(8),
});

async function ensureCrmSeeded() {
  const [{ value: leadCount }] = await db.select({ value: count() }).from(crmLeads);
  if (leadCount > 0) return;

  const allProds = await db.select().from(products).limit(5);
  const allReps = await db.select().from(salesPersons).limit(3);

  const inserted = await db
    .insert(crmLeads)
    .values([
      {
        leadNumber: 'LEAD-2026-001',
        name: 'Vikramaditya Rao',
        company: 'BrightFuture Coaching',
        email: 'vikram@brightfuture.edu.in',
        phone: '+91 98450 88101',
        source: 'website',
        interestedProductId: allProds[0]?.id ?? null,
        estimatedValue: '48000.00',
        stage: 'qualified',
        assignedToId: allReps[0]?.id ?? null,
        nextFollowUp: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        notes: 'Interested in Growth Academy plan for 2 branches',
      },
      {
        leadNumber: 'LEAD-2026-002',
        name: 'Anjali Deshpande',
        company: 'Serenity Day Spa',
        email: 'anjali@serenityspa.in',
        phone: '+91 98200 88102',
        source: 'referral',
        interestedProductId: allProds[1]?.id ?? null,
        estimatedValue: '36000.00',
        stage: 'proposal',
        assignedToId: allReps[1]?.id ?? null,
        nextFollowUp: new Date(Date.now() + 172800000).toISOString().slice(0, 10),
        notes: 'Requested membership wallet & staff commission demo',
      },
      {
        leadNumber: 'LEAD-2026-003',
        name: 'Manoj Tiwari',
        company: 'Skyline Builders',
        email: 'manoj@skylinebuilders.co.in',
        phone: '+91 99100 88103',
        source: 'field_visit',
        interestedProductId: allProds[2]?.id ?? null,
        estimatedValue: '132000.00',
        stage: 'new',
        assignedToId: allReps[2]?.id ?? null,
        nextFollowUp: new Date().toISOString().slice(0, 10),
        notes: 'Looking for multi-site BOQ & RA billing',
      },
    ])
    .returning();

  if (inserted[0]) {
    await db.insert(crmActivities).values({
      leadId: inserted[0].id,
      type: 'call',
      summary: 'Discovery call completed; scheduled live demo for tomorrow.',
      activityDate: new Date().toISOString().slice(0, 10),
      createdBy: 'Priya Nair',
    });
  }
}

export async function crmRoutes(fastify: FastifyInstance) {
  fastify.get('/api/crm/leads', { preHandler: [fastify.authenticate] }, async () => {
    await ensureCrmSeeded();
    const [leads, allProds, allReps, allActs] = await Promise.all([
      db.select().from(crmLeads).orderBy(desc(crmLeads.createdAt)),
      db.select().from(products),
      db.select().from(salesPersons),
      db.select().from(crmActivities).orderBy(desc(crmActivities.createdAt)),
    ]);

    const prodMap = new Map(allProds.map((p) => [p.id, p.name]));
    const repMap = new Map(allReps.map((r) => [r.id, r.name]));
    const actMap = new Map<number, typeof allActs>();
    for (const a of allActs) {
      const list = actMap.get(a.leadId) ?? [];
      list.push(a);
      actMap.set(a.leadId, list);
    }

    return {
      leads: leads.map((l) => ({
        ...l,
        productName: l.interestedProductId ? prodMap.get(l.interestedProductId) ?? 'General' : 'General',
        assigneeName: l.assignedToId ? repMap.get(l.assignedToId) ?? 'Unassigned' : 'Unassigned',
        activities: actMap.get(l.id) ?? [],
      })),
    };
  });

  fastify.post('/api/crm/leads', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = leadSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid lead payload' });
    const leadNumber = `LEAD-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const [lead] = await db
      .insert(crmLeads)
      .values({
        ...parsed.data,
        leadNumber,
        estimatedValue: parsed.data.estimatedValue.toFixed(2),
      })
      .returning();
    return reply.code(201).send({ lead });
  });

  fastify.patch('/api/crm/leads/:id', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = leadSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid lead update' });
    const patch: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.estimatedValue !== undefined) {
      patch.estimatedValue = parsed.data.estimatedValue.toFixed(2);
    }
    const [lead] = await db.update(crmLeads).set(patch).where(eq(crmLeads.id, id)).returning();
    if (!lead) return reply.code(404).send({ error: 'Lead not found' });
    return { lead };
  });

  fastify.delete('/api/crm/leads/:id', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(crmLeads).where(eq(crmLeads.id, id));
    return { ok: true };
  });

  fastify.post('/api/crm/leads/:id/activities', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const leadId = Number((request.params as { id: string }).id);
    const parsed = activitySchema.safeParse(request.body);
    if (!parsed.success || Number.isNaN(leadId)) return reply.code(400).send({ error: 'Invalid activity payload' });
    const [activity] = await db
      .insert(crmActivities)
      .values({
        leadId,
        type: parsed.data.type,
        summary: parsed.data.summary,
        activityDate: parsed.data.activityDate,
        createdBy: request.user.name,
      })
      .returning();
    return reply.code(201).send({ activity });
  });

  fastify.post('/api/crm/leads/:id/convert', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid lead ID' });

    const [lead] = await db.select().from(crmLeads).where(eq(crmLeads.id, id)).limit(1);
    if (!lead) return reply.code(404).send({ error: 'Lead not found' });

    const [customer] = await db
      .insert(customers)
      .values({
        companyName: lead.company,
        contactName: lead.name,
        email: lead.email,
        phone: lead.phone,
        billingAddress: 'Converted from CRM Lead',
        city: 'Bengaluru',
        state: 'Karnataka',
        industry: 'Enterprise',
        status: 'active',
        notes: lead.notes,
      })
      .returning();

    const [updatedLead] = await db
      .update(crmLeads)
      .set({ stage: 'won', convertedCustomerId: customer.id, updatedAt: new Date() })
      .where(eq(crmLeads.id, id))
      .returning();

    return { customer, lead: updatedLead };
  });
}
