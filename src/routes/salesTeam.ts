import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  salesPersons,
  salesPersonProductTraining,
  dailySalesAssignments,
  fieldVisits,
  products,
  employees,
} from '../db/schema.js';

const createSalesPersonSchema = z.object({
  employeeId: z.coerce.number().int().positive().optional().nullable(),
  employeeCode: z.string().min(2).optional(),
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(6).optional(),
  territory: z.string().min(2),
  dailyTargetAmount: z.coerce.number().nonnegative().default(25000),
  commissionRate: z.coerce.number().nonnegative().max(50).default(5),
  status: z.enum(['active', 'on_leave', 'inactive']).default('active'),
});

const upsertTrainingSchema = z.object({
  productId: z.coerce.number().int().positive(),
  trainingStatus: z.enum(['assigned', 'in_training', 'demo_certified', 'expert']),
  demoScore: z.coerce.number().int().min(0).max(100).default(0),
  notes: z.string().optional().nullable(),
});

const createAssignmentSchema = z.object({
  assignmentDate: z.string().min(8),
  salesPersonId: z.coerce.number().int().positive(),
  productId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  targetVisits: z.coerce.number().int().positive().default(5),
  targetDemos: z.coerce.number().int().positive().default(3),
  targetConversions: z.coerce.number().int().nonnegative().default(1),
  notes: z.string().optional().nullable(),
});

const updateAssignmentSchema = z.object({
  status: z.enum(['assigned', 'in_progress', 'completed']),
});

const createVisitSchema = z.object({
  assignmentId: z.coerce.number().int().positive().optional().nullable(),
  salesPersonId: z.coerce.number().int().positive(),
  productId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  prospectName: z.string().min(2),
  prospectCompany: z.string().min(2),
  prospectPhone: z.string().min(6),
  location: z.string().min(2),
  visitDate: z.string().min(8),
  demoGiven: z.boolean().default(true),
  outcome: z.enum(['scheduled', 'demo_done', 'follow_up', 'converted', 'not_interested']),
  dealValue: z.coerce.number().nonnegative().default(0),
  remarks: z.string().optional().nullable(),
});

export async function salesTeamRoutes(fastify: FastifyInstance) {
  // List salespersons with aggregated metrics
  fastify.get(
    '/api/sales-team',
    { preHandler: [fastify.authenticate] },
    async () => {
      const [reps, trainings, assignments, visits] = await Promise.all([
        db.select().from(salesPersons).orderBy(desc(salesPersons.createdAt)),
        db.select().from(salesPersonProductTraining),
        db.select().from(dailySalesAssignments),
        db.select().from(fieldVisits),
      ]);

      const enriched = reps.map((rep) => {
        const repTrainings = trainings.filter((t) => t.salesPersonId === rep.id);
        const certifiedCount = repTrainings.filter(
          (t) => t.trainingStatus === 'demo_certified' || t.trainingStatus === 'expert'
        ).length;
        const repVisits = visits.filter((v) => v.salesPersonId === rep.id);
        const demosGiven = repVisits.filter((v) => v.demoGiven).length;
        const conversions = repVisits.filter((v) => v.outcome === 'converted').length;
        const revenueClosed = repVisits.reduce((s, v) => s + Number(v.dealValue), 0);
        const commissionEarned = repVisits.reduce(
          (s, v) => s + Number(v.commissionEarned),
          0
        );
        const repAssignments = assignments.filter((a) => a.salesPersonId === rep.id);

        return {
          ...rep,
          trainedProductsCount: repTrainings.length,
          certifiedProductsCount: certifiedCount,
          totalAssignments: repAssignments.length,
          totalVisits: repVisits.length,
          demosGiven,
          conversions,
          conversionRate:
            repVisits.length > 0
              ? Math.round((conversions / repVisits.length) * 100)
              : 0,
          revenueClosed,
          commissionEarned,
        };
      });

      return { salesPersons: enriched };
    }
  );

  fastify.post(
    '/api/sales-team',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = createSalesPersonSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid salesperson payload',
          details: parsed.error.flatten(),
        });
      }

      let empCode = parsed.data.employeeCode;
      let repName = parsed.data.name;
      let repEmail = parsed.data.email;
      let repPhone = parsed.data.phone;

      if (parsed.data.employeeId) {
        const [emp] = await db
          .select()
          .from(employees)
          .where(eq(employees.id, parsed.data.employeeId))
          .limit(1);
        if (!emp) return reply.code(404).send({ error: 'Selected HR employee not found' });
        empCode = emp.employeeCode;
        repName = emp.name;
        repEmail = emp.email;
        repPhone = emp.phone;
      }

      if (!empCode || !repName || !repEmail || !repPhone) {
        return reply.code(400).send({ error: 'Please select an HR employee or provide all details' });
      }

      const [created] = await db
        .insert(salesPersons)
        .values({
          employeeId: parsed.data.employeeId ?? null,
          employeeCode: empCode.toUpperCase(),
          name: repName,
          email: repEmail.toLowerCase(),
          phone: repPhone,
          territory: parsed.data.territory,
          dailyTargetAmount: parsed.data.dailyTargetAmount.toFixed(2),
          commissionRate: parsed.data.commissionRate.toFixed(2),
          status: parsed.data.status,
        })
        .returning();

      return reply.code(201).send({ salesPerson: created });
    }
  );

  fastify.patch(
    '/api/sales-team/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = createSalesPersonSchema.partial().safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) {
        return reply.code(400).send({ error: 'Invalid salesperson update' });
      }
      const patch: Record<string, unknown> = { ...parsed.data };
      if (parsed.data.dailyTargetAmount !== undefined) patch.dailyTargetAmount = parsed.data.dailyTargetAmount.toFixed(2);
      if (parsed.data.commissionRate !== undefined) patch.commissionRate = parsed.data.commissionRate.toFixed(2);
      if (parsed.data.employeeCode !== undefined) patch.employeeCode = parsed.data.employeeCode.toUpperCase();

      const [updated] = await db.update(salesPersons).set(patch).where(eq(salesPersons.id, id)).returning();
      if (!updated) return reply.code(404).send({ error: 'Salesperson not found' });
      return { salesPerson: updated };
    }
  );

  fastify.delete(
    '/api/sales-team/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(salesPersons).where(eq(salesPersons.id, id));
      return { ok: true };
    }
  );

  // Product Demo Training Matrix
  fastify.get(
    '/api/sales-team/training',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { salesPersonId } = request.query as { salesPersonId?: string };
      const allTrainings = await db
        .select()
        .from(salesPersonProductTraining)
        .orderBy(desc(salesPersonProductTraining.updatedAt));

      const [reps, allProducts] = await Promise.all([
        db.select().from(salesPersons),
        db.select().from(products),
      ]);
      const repMap = new Map(reps.map((r) => [r.id, r]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));

      let result = allTrainings.map((t) => ({
        ...t,
        salesPersonName: repMap.get(t.salesPersonId)?.name ?? 'Unknown',
        employeeCode: repMap.get(t.salesPersonId)?.employeeCode ?? '',
        productName: prodMap.get(t.productId)?.name ?? 'Unknown',
        productCode: prodMap.get(t.productId)?.code ?? '',
      }));

      if (salesPersonId && salesPersonId !== 'all') {
        result = result.filter((t) => t.salesPersonId === Number(salesPersonId));
      }

      return { trainings: result };
    }
  );

  fastify.post(
    '/api/sales-team/:id/training',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const salesPersonId = Number(id);
      const parsed = upsertTrainingSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(salesPersonId)) {
        return reply.code(400).send({ error: 'Invalid training payload' });
      }

      const [existing] = await db
        .select()
        .from(salesPersonProductTraining)
        .where(
          and(
            eq(salesPersonProductTraining.salesPersonId, salesPersonId),
            eq(salesPersonProductTraining.productId, parsed.data.productId)
          )
        )
        .limit(1);

      const isCertified =
        parsed.data.trainingStatus === 'demo_certified' ||
        parsed.data.trainingStatus === 'expert';

      if (existing) {
        const [updated] = await db
          .update(salesPersonProductTraining)
          .set({
            trainingStatus: parsed.data.trainingStatus,
            demoScore: parsed.data.demoScore,
            certifiedAt: isCertified ? new Date() : null,
            notes: parsed.data.notes ?? null,
            updatedAt: new Date(),
          })
          .where(eq(salesPersonProductTraining.id, existing.id))
          .returning();
        return { training: updated };
      }

      const [created] = await db
        .insert(salesPersonProductTraining)
        .values({
          salesPersonId,
          productId: parsed.data.productId,
          trainingStatus: parsed.data.trainingStatus,
          demoScore: parsed.data.demoScore,
          certifiedAt: isCertified ? new Date() : null,
          notes: parsed.data.notes ?? null,
        })
        .returning();

      return reply.code(201).send({ training: created });
    }
  );

  // Daily Sales Assignments
  fastify.get(
    '/api/assignments',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { date, salesPersonId } = request.query as {
        date?: string;
        salesPersonId?: string;
      };

      const [allAssignments, reps, allProducts, visits] = await Promise.all([
        db
          .select()
          .from(dailySalesAssignments)
          .orderBy(desc(dailySalesAssignments.assignmentDate), desc(dailySalesAssignments.id)),
        db.select().from(salesPersons),
        db.select().from(products),
        db.select().from(fieldVisits),
      ]);

      const repMap = new Map(reps.map((r) => [r.id, r]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));

      let result = allAssignments.map((a) => {
        const linkedVisits = visits.filter(
          (v) =>
            v.assignmentId === a.id ||
            (v.salesPersonId === a.salesPersonId &&
              v.productId === a.productId &&
              v.visitDate === a.assignmentDate)
        );
        return {
          ...a,
          salesPersonName: repMap.get(a.salesPersonId)?.name ?? 'Unknown',
          territory: repMap.get(a.salesPersonId)?.territory ?? '',
          productName: prodMap.get(a.productId)?.name ?? 'Unknown',
          productCode: prodMap.get(a.productId)?.code ?? '',
          actualVisits: linkedVisits.length,
          actualDemos: linkedVisits.filter((v) => v.demoGiven).length,
          actualConversions: linkedVisits.filter((v) => v.outcome === 'converted').length,
          revenueAchieved: linkedVisits.reduce((s, v) => s + Number(v.dealValue), 0),
        };
      });

      if (date) {
        result = result.filter((a) => a.assignmentDate === date);
      }
      if (salesPersonId && salesPersonId !== 'all') {
        result = result.filter((a) => a.salesPersonId === Number(salesPersonId));
      }

      return { assignments: result };
    }
  );

  fastify.post(
    '/api/assignments',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = createAssignmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid assignment payload',
          details: parsed.error.flatten(),
        });
      }

      const [created] = await db
        .insert(dailySalesAssignments)
        .values({
          assignmentDate: parsed.data.assignmentDate,
          salesPersonId: parsed.data.salesPersonId,
          productId: parsed.data.productId,
          customerId: parsed.data.customerId ?? null,
          targetVisits: parsed.data.targetVisits,
          targetDemos: parsed.data.targetDemos,
          targetConversions: parsed.data.targetConversions,
          notes: parsed.data.notes ?? null,
          status: 'assigned',
        })
        .returning();

      return reply.code(201).send({ assignment: created });
    }
  );

  fastify.patch(
    '/api/assignments/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const assignmentId = Number(id);
      const parsed = updateAssignmentSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(assignmentId)) {
        return reply.code(400).send({ error: 'Invalid assignment status' });
      }

      const [updated] = await db
        .update(dailySalesAssignments)
        .set({ status: parsed.data.status })
        .where(eq(dailySalesAssignments.id, assignmentId))
        .returning();

      if (!updated) {
        return reply.code(404).send({ error: 'Assignment not found' });
      }

      return { assignment: updated };
    }
  );

  // Field Visits & Demo Conversions
  fastify.get(
    '/api/field-visits',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const { outcome, salesPersonId } = request.query as {
        outcome?: string;
        salesPersonId?: string;
      };

      const [visits, reps, allProducts] = await Promise.all([
        db.select().from(fieldVisits).orderBy(desc(fieldVisits.createdAt)),
        db.select().from(salesPersons),
        db.select().from(products),
      ]);

      const repMap = new Map(reps.map((r) => [r.id, r]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));

      let result = visits.map((v) => ({
        ...v,
        salesPersonName: repMap.get(v.salesPersonId)?.name ?? 'Unknown',
        productName: prodMap.get(v.productId)?.name ?? 'Unknown',
        productCode: prodMap.get(v.productId)?.code ?? '',
      }));

      if (outcome && outcome !== 'all') {
        result = result.filter((v) => v.outcome === outcome);
      }
      if (salesPersonId && salesPersonId !== 'all') {
        result = result.filter((v) => v.salesPersonId === Number(salesPersonId));
      }

      return { visits: result };
    }
  );

  fastify.post(
    '/api/field-visits',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = createVisitSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid field visit payload',
          details: parsed.error.flatten(),
        });
      }

      const [rep] = await db
        .select()
        .from(salesPersons)
        .where(eq(salesPersons.id, parsed.data.salesPersonId))
        .limit(1);

      if (!rep) {
        return reply.code(404).send({ error: 'Salesperson not found' });
      }

      const dealVal = parsed.data.outcome === 'converted' ? parsed.data.dealValue : 0;
      const commissionEarned = (dealVal * Number(rep.commissionRate)) / 100;
      const visitNumber = `VIS-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;

      const [created] = await db
        .insert(fieldVisits)
        .values({
          visitNumber,
          assignmentId: parsed.data.assignmentId ?? null,
          salesPersonId: parsed.data.salesPersonId,
          productId: parsed.data.productId,
          customerId: parsed.data.customerId ?? null,
          prospectName: parsed.data.prospectName,
          prospectCompany: parsed.data.prospectCompany,
          prospectPhone: parsed.data.prospectPhone,
          location: parsed.data.location,
          visitDate: parsed.data.visitDate,
          demoGiven: parsed.data.demoGiven,
          outcome: parsed.data.outcome,
          dealValue: dealVal.toFixed(2),
          commissionEarned: commissionEarned.toFixed(2),
          remarks: parsed.data.remarks ?? null,
        })
        .returning();

      return reply.code(201).send({ visit: created });
    }
  );

  fastify.delete(
    '/api/assignments/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(dailySalesAssignments).where(eq(dailySalesAssignments.id, id));
      return { ok: true };
    }
  );

  fastify.patch(
    '/api/field-visits/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = createVisitSchema.partial().safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid visit update' });
      const patch: Record<string, unknown> = { ...parsed.data };
      if (parsed.data.dealValue !== undefined) patch.dealValue = parsed.data.dealValue.toFixed(2);
      const [visit] = await db.update(fieldVisits).set(patch).where(eq(fieldVisits.id, id)).returning();
      if (!visit) return reply.code(404).send({ error: 'Visit not found' });
      return { visit };
    }
  );

  fastify.delete(
    '/api/field-visits/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(fieldVisits).where(eq(fieldVisits.id, id));
      return { ok: true };
    }
  );
}
