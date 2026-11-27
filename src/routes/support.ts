import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  supportAgents,
  supportTickets,
  customers,
  products,
  productPlans,
  employees,
} from '../db/schema.js';

const agentSchema = z.object({
  employeeId: z.coerce.number().int().positive().optional().nullable(),
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(6).optional(),
  department: z.string().default('Customer Care'),
  specialization: z.string().default('All ERP Products'),
  status: z.enum(['active', 'busy', 'offline']).default('active'),
});

const ticketSchema = z.object({
  customerId: z.coerce.number().int().positive().optional().nullable(),
  productId: z.coerce.number().int().positive().optional().nullable(),
  assignedAgentId: z.coerce.number().int().positive().optional().nullable(),
  subject: z.string().min(3),
  description: z.string().min(4),
  category: z.enum(['complaint', 'bug', 'billing', 'onboarding', 'feature_request']).default('complaint'),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  status: z.enum(['open', 'in_progress', 'waiting_customer', 'resolved', 'closed']).default('open'),
  resolutionNotes: z.string().optional().nullable(),
});

async function ensureSupportSeeded() {
  const [{ value: agentCount }] = await db.select({ value: count() }).from(supportAgents);
  if (agentCount > 0) return;

  const agents = await db
    .insert(supportAgents)
    .values([
      {
        name: 'Divya Menon',
        email: 'divya.support@ethertrix.com',
        phone: '+91 98450 77001',
        department: 'L1 Customer Care',
        specialization: 'Billing & Onboarding',
        status: 'active',
      },
      {
        name: 'Siddharth Rao',
        email: 'siddharth.tech@ethertrix.com',
        phone: '+91 98450 77002',
        department: 'L2 Technical Support',
        specialization: 'POS, Manufacturing & Integrations',
        status: 'active',
      },
    ])
    .returning();

  const [firstCust] = await db.select().from(customers).limit(1);
  const [firstProd] = await db.select().from(products).limit(1);

  await db.insert(supportTickets).values([
    {
      ticketNumber: 'TKT-2026-101',
      customerId: firstCust?.id ?? null,
      productId: firstProd?.id ?? null,
      assignedAgentId: agents[0].id,
      subject: 'WhatsApp fee reminder template setup',
      description: 'Customer requested custom institute branding on automated fee reminder messages.',
      category: 'onboarding',
      priority: 'medium',
      status: 'in_progress',
      resolutionNotes: 'Template submitted for approval',
    },
    {
      ticketNumber: 'TKT-2026-102',
      customerId: firstCust?.id ?? null,
      productId: firstProd?.id ?? null,
      assignedAgentId: agents[1].id,
      subject: 'GST invoice PDF logo alignment',
      description: 'Thermal receipt and A4 tax invoice header logo needs resizing.',
      category: 'complaint',
      priority: 'high',
      status: 'open',
    },
  ]);
}

export async function supportRoutes(fastify: FastifyInstance) {
  // Support Agents CRUD
  fastify.get('/api/support/agents', { preHandler: [fastify.authenticate] }, async () => {
    await ensureSupportSeeded();
    const agents = await db.select().from(supportAgents).orderBy(desc(supportAgents.createdAt));
    return { agents };
  });

  fastify.post('/api/support/agents', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = agentSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid agent payload' });

    let name = parsed.data.name;
    let email = parsed.data.email;
    let phone = parsed.data.phone;
    let department = parsed.data.department;

    if (parsed.data.employeeId) {
      const [emp] = await db
        .select()
        .from(employees)
        .where(eq(employees.id, parsed.data.employeeId))
        .limit(1);
      if (!emp) return reply.code(404).send({ error: 'Selected HR employee not found' });
      name = emp.name;
      email = emp.email;
      phone = emp.phone;
      department = emp.department;
    }

    if (!name || !email || !phone) {
      return reply.code(400).send({ error: 'Please select an HR employee or provide agent details' });
    }

    const [agent] = await db
      .insert(supportAgents)
      .values({
        employeeId: parsed.data.employeeId ?? null,
        name,
        email,
        phone,
        department,
        specialization: parsed.data.specialization,
        status: parsed.data.status,
      })
      .returning();
    return reply.code(201).send({ agent });
  });

  fastify.patch('/api/support/agents/:id', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = agentSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid agent update' });
    const [agent] = await db.update(supportAgents).set(parsed.data).where(eq(supportAgents.id, id)).returning();
    if (!agent) return reply.code(404).send({ error: 'Agent not found' });
    return { agent };
  });

  fastify.delete('/api/support/agents/:id', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(supportAgents).where(eq(supportAgents.id, id));
    return { ok: true };
  });

  // Support Tickets / Complaints CRUD
  fastify.get('/api/support/tickets', { preHandler: [fastify.authenticate] }, async () => {
    await ensureSupportSeeded();
    const [tickets, allCust, allProd, allAgents] = await Promise.all([
      db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)),
      db.select().from(customers),
      db.select().from(products),
      db.select().from(supportAgents),
    ]);
    const custMap = new Map(allCust.map((c) => [c.id, c.companyName]));
    const prodMap = new Map(allProd.map((p) => [p.id, p.name]));
    const agentMap = new Map(allAgents.map((a) => [a.id, a.name]));

    return {
      tickets: tickets.map((t) => ({
        ...t,
        customerName: t.customerId ? custMap.get(t.customerId) ?? 'Unknown' : 'General',
        productName: t.productId ? prodMap.get(t.productId) ?? 'General' : 'All Products',
        agentName: t.assignedAgentId ? agentMap.get(t.assignedAgentId) ?? 'Unassigned' : 'Unassigned',
      })),
    };
  });

  fastify.post('/api/support/tickets', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = ticketSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid ticket payload' });
    const ticketNumber = `TKT-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const [ticket] = await db
      .insert(supportTickets)
      .values({ ...parsed.data, ticketNumber })
      .returning();
    return reply.code(201).send({ ticket });
  });

  fastify.patch('/api/support/tickets/:id', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = ticketSchema.partial().safeParse(request.body);
    if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ticket update' });
    const [ticket] = await db
      .update(supportTickets)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(supportTickets.id, id))
      .returning();
    if (!ticket) return reply.code(404).send({ error: 'Ticket not found' });
    return { ticket };
  });

  fastify.delete('/api/support/tickets/:id', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
    await db.delete(supportTickets).where(eq(supportTickets.id, id));
    return { ok: true };
  });

  // Smart ERP Support Chatbot Endpoint
  fastify.post('/api/support/chatbot', { preHandler: [fastify.authenticate] }, async (request) => {
    const { message } = (request.body as { message?: string }) ?? {};
    const q = (message ?? '').trim().toLowerCase();

    if (!q) {
      return {
        reply: 'Hello! I am the Ethertrix ERP Support Assistant. Ask me about our 20+ ERP products, plan pricing, billing/invoices, or type "raise ticket: <issue>" to log a complaint.',
      };
    }

    if (q.startsWith('raise ticket:') || q.startsWith('complaint:')) {
      const subject = message!.split(':').slice(1).join(':').trim() || 'Chatbot Escalated Issue';
      const ticketNumber = `TKT-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const [created] = await db
        .insert(supportTickets)
        .values({
          ticketNumber,
          subject,
          description: `Auto-created from Support Chatbot: "${subject}"`,
          category: 'complaint',
          priority: 'high',
          status: 'open',
        })
        .returning();
      return {
        reply: `I have created support ticket **${created.ticketNumber}** ("${created.subject}") with High priority. Our Customer Care team will follow up shortly.`,
        createdTicket: created,
      };
    }

    const allProducts = await db.select().from(products);
    const matched = allProducts.find(
      (p) => q.includes(p.name.toLowerCase()) || q.includes(p.code.toLowerCase())
    );
    if (matched) {
      const plans = await db.select().from(productPlans).where(eq(productPlans.productId, matched.id));
      const planSummary = plans
        .map((pl) => `${pl.name}: ₹${pl.monthlyPrice}/mo (₹${pl.annualPrice}/yr)`)
        .join(' | ');
      return {
        reply: `**${matched.name} (${matched.code})** — ${matched.shortFocus}.\nModules: ${matched.modules.join(', ')}.\nPlans: ${planSummary || 'Custom pricing'}.`,
      };
    }

    if (q.includes('price') || q.includes('plan') || q.includes('product')) {
      return {
        reply: `We currently offer **${allProducts.length} vertical ERP/CRM products**, each with Monthly, Quarterly (8% off), and Annual (20% off) plans. Mention any product name (e.g. "Clinic Management" or "Restaurant POS") for exact pricing.`,
      };
    }

    if (q.includes('payment') || q.includes('invoice') || q.includes('upi') || q.includes('gst')) {
      return {
        reply: 'Payments can be collected in the **Payment Portal** via UPI, Card, NetBanking, NEFT/RTGS, or Corporate Wallet. All confirmed orders automatically generate a 18% GST invoice.',
      };
    }

    return {
      reply: 'I can help with product plans, GST invoicing, payment settlements, or raising complaints. To log an issue directly, type `raise ticket: <your issue>`.',
    };
  });
}
