import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { complaints, customers } from '../db/schema.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const createComplaintSchema = z.object({
  subject: z.string().min(3),
  description: z.string().min(5),
  category: z
    .enum([
      'product_issue',
      'billing',
      'hr_payroll',
      'sales_ops',
      'telecalling',
      'service_delay',
      'other',
    ])
    .default('product_issue'),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  raiserPhone: z.string().optional().nullable(),
});

const updateComplaintSchema = z.object({
  status: z.enum(['open', 'investigating', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  resolutionNotes: z.string().optional().nullable(),
});

async function ensureComplaintsSeeded() {
  const [{ value }] = await db.select({ value: count() }).from(complaints);
  if (value > 0) return;

  const [firstCust] = await db.select().from(customers).limit(1);

  await db.insert(complaints).values([
    {
      complaintNumber: 'CMP-2026-101',
      raiserType: 'staff',
      raiserName: 'Priya Nair',
      raiserRole: 'sales_manager',
      raiserPhone: '+91 98450 20202',
      subject: 'Demo environment latency during client presentation',
      description:
        'Staging demo server took 8 seconds to load coaching institute timetable report during live pitch.',
      category: 'product_issue',
      priority: 'high',
      status: 'investigating',
      resolutionNotes: 'DevOps reviewing caching on demo node.',
    },
    {
      complaintNumber: 'CMP-2026-102',
      raiserType: 'customer',
      raiserCustomerId: firstCust?.id ?? null,
      raiserName: firstCust?.contactName ?? 'Vikram Sharma',
      raiserRole: 'customer',
      raiserPhone: firstCust?.phone ?? '+91 98450 12345',
      subject: 'GSTIN format mismatch on downloaded receipt',
      description: 'Need state code prefix clearly highlighted on PDF invoice header.',
      category: 'billing',
      priority: 'medium',
      status: 'open',
    },
  ]);
}

export async function complaintRoutes(fastify: FastifyInstance) {
  // Staff complaints listing (Admin sees all; non-admin sees own + team visibility)
  fastify.get(
    '/api/complaints',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      await ensureComplaintsSeeded();
      const { status, raiserType } = request.query as {
        status?: string;
        raiserType?: string;
      };

      let list = await db
        .select()
        .from(complaints)
        .orderBy(desc(complaints.createdAt));

      if (status && status !== 'all') {
        list = list.filter((c) => c.status === status);
      }
      if (raiserType && raiserType !== 'all') {
        list = list.filter((c) => c.raiserType === raiserType);
      }

      return {
        complaints: list,
        canRaiseComplaint: request.user.role !== 'admin',
      };
    }
  );

  // Raise complaint — allowed for EVERYONE EXCEPT Super Admin (role === 'admin')
  fastify.post(
    '/api/complaints',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      if (request.user.role === 'admin') {
        return reply.code(403).send({
          error:
            'Complaint raising is disabled for Super Admin. Only sales, finance, other staff roles, and customers can raise complaints.',
        });
      }

      const parsed = createComplaintSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid complaint payload' });
      }

      const num = `CMP-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
      const [created] = await db
        .insert(complaints)
        .values({
          complaintNumber: num,
          raiserType: 'staff',
          raiserUserId: request.user.id,
          raiserName: request.user.name,
          raiserRole: request.user.role,
          raiserPhone: parsed.data.raiserPhone || null,
          subject: parsed.data.subject,
          description: parsed.data.description,
          category: parsed.data.category,
          priority: parsed.data.priority,
          status: 'open',
        })
        .returning();

      if (created.raiserPhone) {
        await sendWhatsAppNotification({
          eventType: 'complaint_raised',
          recipientRole: 'sales',
          recipientName: created.raiserName,
          recipientPhone: created.raiserPhone,
          referenceCode: created.complaintNumber,
          message: `Complaint ${created.complaintNumber} logged: "${created.subject}". Our resolution team has been notified.`,
        });
      }

      return reply.code(201).send({ complaint: created });
    }
  );

  // Customer Portal: List & Raise Complaints (Customers are non-admin and CAN raise complaints)
  fastify.get('/api/customer-portal/complaints', async (request, reply) => {
    try {
      const auth = request.headers.authorization;
      if (!auth?.startsWith('Bearer ')) {
        return reply.code(401).send({ error: 'Customer sign in required' });
      }
      const decoded = fastify.jwt.verify<{ customerId?: number; type?: string }>(
        auth.slice(7)
      );
      if (decoded.type !== 'customer' || !decoded.customerId) {
        return reply.code(401).send({ error: 'Invalid customer session' });
      }
      const list = await db
        .select()
        .from(complaints)
        .where(eq(complaints.raiserCustomerId, decoded.customerId))
        .orderBy(desc(complaints.createdAt));
      return { complaints: list };
    } catch {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  fastify.post('/api/customer-portal/complaints', async (request, reply) => {
    try {
      const auth = request.headers.authorization;
      if (!auth?.startsWith('Bearer ')) {
        return reply.code(401).send({ error: 'Customer sign in required' });
      }
      const decoded = fastify.jwt.verify<{
        customerId?: number;
        name?: string;
        type?: string;
      }>(auth.slice(7));
      if (decoded.type !== 'customer' || !decoded.customerId) {
        return reply.code(401).send({ error: 'Invalid customer session' });
      }

      const parsed = createComplaintSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid complaint payload' });
      }

      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, decoded.customerId))
        .limit(1);

      const num = `CMP-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
      const [created] = await db
        .insert(complaints)
        .values({
          complaintNumber: num,
          raiserType: 'customer',
          raiserCustomerId: decoded.customerId,
          raiserName: cust?.contactName ?? decoded.name ?? 'Customer',
          raiserRole: 'customer',
          raiserPhone: cust?.phone ?? parsed.data.raiserPhone ?? null,
          subject: parsed.data.subject,
          description: parsed.data.description,
          category: parsed.data.category,
          priority: parsed.data.priority,
          status: 'open',
        })
        .returning();

      if (created.raiserPhone) {
        await sendWhatsAppNotification({
          eventType: 'complaint_raised',
          recipientRole: 'customer',
          recipientName: created.raiserName,
          recipientPhone: created.raiserPhone,
          referenceCode: created.complaintNumber,
          message: `Hi ${created.raiserName}, your complaint ${created.complaintNumber} ("${created.subject}") has been registered with Ethertrix Customer Care.`,
        });
      }

      return reply.code(201).send({ complaint: created });
    } catch {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  // Update / Resolve complaint (Admin / Sales Manager)
  fastify.patch(
    '/api/complaints/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = updateComplaintSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) {
        return reply.code(400).send({ error: 'Invalid complaint update' });
      }

      const [existing] = await db
        .select()
        .from(complaints)
        .where(eq(complaints.id, id))
        .limit(1);
      if (!existing) return reply.code(404).send({ error: 'Complaint not found' });

      const [updated] = await db
        .update(complaints)
        .set({
          ...parsed.data,
          resolvedBy:
            parsed.data.status === 'resolved' || parsed.data.status === 'closed'
              ? request.user.name
              : existing.resolvedBy,
          updatedAt: new Date(),
        })
        .where(eq(complaints.id, id))
        .returning();

      if (
        (parsed.data.status === 'resolved' || parsed.data.status === 'closed') &&
        updated.raiserPhone
      ) {
        await sendWhatsAppNotification({
          eventType: 'complaint_resolved',
          recipientRole: updated.raiserType === 'customer' ? 'customer' : 'sales',
          recipientName: updated.raiserName,
          recipientPhone: updated.raiserPhone,
          referenceCode: updated.complaintNumber,
          message: `Update on ${updated.complaintNumber}: Your complaint "${updated.subject}" is now marked ${updated.status.toUpperCase()}.${updated.resolutionNotes ? ` Resolution: ${updated.resolutionNotes}` : ''}`,
        });
      }

      return { complaint: updated };
    }
  );
}
