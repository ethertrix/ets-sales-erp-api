import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  customers,
  dailySalesAssignments,
  fieldVisits,
  hrIncentives,
  productPlans,
  products,
  salesCustomerFeedback,
  salesOrderItems,
  salesOrders,
  salesPersons,
  subscriptions,
  users,
} from '../db/schema.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const feedbackSchema = z.object({
  salesOrderId: z.coerce.number().int().positive().optional().nullable(),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  salesPersonId: z.coerce.number().int().positive().optional().nullable(),
  productId: z.coerce.number().int().positive().optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  sentiment: z.enum(['positive', 'neutral', 'negative']).default('positive'),
  feedbackText: z.string().min(4),
  followUpRequired: z.boolean().default(false),
});

const importAssignmentSchema = z.object({
  toSalesPersonId: z.coerce.number().int().positive(),
  fromSalesPersonId: z.coerce.number().int().positive().optional().nullable(),
  assignmentIds: z.array(z.coerce.number().int().positive()).optional(),
  importedTasks: z
    .array(
      z.object({
        assignmentDate: z.string().min(8),
        productId: z.coerce.number().int().positive(),
        customerId: z.coerce.number().int().positive().optional().nullable(),
        targetVisits: z.coerce.number().int().positive().default(5),
        targetDemos: z.coerce.number().int().positive().default(3),
        targetConversions: z.coerce.number().int().nonnegative().default(1),
        notes: z.string().optional().nullable(),
      })
    )
    .optional(),
  reason: z.string().optional().nullable(),
});

async function ensureFeedbackSeeded() {
  const [{ value }] = await db.select({ value: count() }).from(salesCustomerFeedback);
  if (value > 0) return;

  const [firstOrder] = await db.select().from(salesOrders).limit(1);
  const [firstCust] = await db.select().from(customers).limit(1);
  const [firstRep] = await db.select().from(salesPersons).limit(1);
  const [firstProd] = await db.select().from(products).limit(1);

  if (firstCust && firstProd) {
    await db.insert(salesCustomerFeedback).values([
      {
        salesOrderId: firstOrder?.id ?? null,
        customerId: firstCust.id,
        salesPersonId: firstRep?.id ?? null,
        productId: firstProd.id,
        rating: 5,
        sentiment: 'positive',
        feedbackText: 'Smooth product demo and fast GST billing setup. Team onboarded in 2 days.',
        followUpRequired: false,
        recordedBy: 'Priya Nair',
      },
      {
        salesOrderId: null,
        customerId: firstCust.id,
        salesPersonId: firstRep?.id ?? null,
        productId: firstProd.id,
        rating: 4,
        sentiment: 'neutral',
        feedbackText: 'Requested additional WhatsApp reminder templates for parent portal.',
        followUpRequired: true,
        recordedBy: 'Arjun Mehta',
      },
    ]);
  }
}

export async function salesReportRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/sales-reports/analytics',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      await ensureFeedbackSeeded();

      const { startDate, endDate, salesPersonId, productId, stage, paymentStatus } =
        request.query as {
          startDate?: string;
          endDate?: string;
          salesPersonId?: string;
          productId?: string;
          stage?: string;
          paymentStatus?: string;
        };

      const [
        allOrders,
        allItems,
        allCustomers,
        allProducts,
        allPlans,
        allReps,
        allUsers,
        allSubs,
        allVisits,
        allAssignments,
        allFeedback,
        allIncentives,
      ] = await Promise.all([
        db.select().from(salesOrders).orderBy(desc(salesOrders.createdAt)),
        db.select().from(salesOrderItems),
        db.select().from(customers),
        db.select().from(products),
        db.select().from(productPlans),
        db.select().from(salesPersons),
        db.select().from(users),
        db.select().from(subscriptions),
        db.select().from(fieldVisits),
        db.select().from(dailySalesAssignments).orderBy(desc(dailySalesAssignments.createdAt)),
        db.select().from(salesCustomerFeedback).orderBy(desc(salesCustomerFeedback.createdAt)),
        db.select().from(hrIncentives),
      ]);

      const custMap = new Map(allCustomers.map((c) => [c.id, c]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      const planMap = new Map(allPlans.map((pl) => [pl.id, pl]));
      const repMap = new Map(allReps.map((r) => [r.id, r]));
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const itemsByOrder = new Map<number, typeof allItems>();
      for (const item of allItems) {
        const list = itemsByOrder.get(item.salesOrderId) ?? [];
        list.push(item);
        itemsByOrder.set(item.salesOrderId, list);
      }

      const selectedRep = salesPersonId && salesPersonId !== 'all' ? Number(salesPersonId) : null;
      const selectedProd = productId && productId !== 'all' ? Number(productId) : null;

      let filteredOrders = allOrders;
      if (startDate) {
        const startTs = new Date(startDate).getTime();
        filteredOrders = filteredOrders.filter((o) => new Date(o.createdAt).getTime() >= startTs);
      }
      if (endDate) {
        const endTs = new Date(`${endDate}T23:59:59`).getTime();
        filteredOrders = filteredOrders.filter((o) => new Date(o.createdAt).getTime() <= endTs);
      }
      if (stage && stage !== 'all') {
        filteredOrders = filteredOrders.filter((o) => o.stage === stage);
      }
      if (paymentStatus && paymentStatus !== 'all') {
        filteredOrders = filteredOrders.filter((o) => o.paymentStatus === paymentStatus);
      }
      if (selectedProd) {
        filteredOrders = filteredOrders.filter((o) =>
          (itemsByOrder.get(o.id) ?? []).some((it) => it.productId === selectedProd)
        );
      }
      if (selectedRep) {
        const rep = repMap.get(selectedRep);
        filteredOrders = filteredOrders.filter(
          (o) => rep?.userId && o.salesRepId === rep.userId
        );
      }

      const activeOrders = filteredOrders.filter((o) => o.stage !== 'cancelled');
      const confirmedOrders = filteredOrders.filter((o) => o.stage === 'confirmed');
      const totalRevenue = activeOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
      const collectedRevenue = activeOrders.reduce((s, o) => s + Number(o.paidAmount), 0);
      const pendingReceivables = Math.max(0, totalRevenue - collectedRevenue);
      const avgDealSize = activeOrders.length > 0 ? totalRevenue / activeOrders.length : 0;
      const conversionRate =
        filteredOrders.length > 0
          ? Math.round((confirmedOrders.length / filteredOrders.length) * 100)
          : 0;

      // Stage breakdown
      const stageKeys = ['lead', 'quote', 'negotiation', 'confirmed', 'cancelled'] as const;
      const stageBreakdown = stageKeys.map((st) => {
        const rows = filteredOrders.filter((o) => o.stage === st);
        return {
          stage: st,
          count: rows.length,
          amount: rows.reduce((s, o) => s + Number(o.totalAmount), 0),
        };
      });

      // Payment status breakdown
      const paymentKeys = ['paid', 'partial', 'unpaid', 'refunded'] as const;
      const paymentBreakdown = paymentKeys.map((ps) => {
        const rows = filteredOrders.filter((o) => o.paymentStatus === ps);
        return {
          status: ps,
          count: rows.length,
          amount: rows.reduce((s, o) => s + Number(o.totalAmount), 0),
        };
      });

      // Product performance
      const prodStats = new Map<
        number,
        { productId: number; code: string; name: string; category: string; orders: number; units: number; revenue: number }
      >();
      for (const order of activeOrders) {
        for (const it of itemsByOrder.get(order.id) ?? []) {
          if (selectedProd && it.productId !== selectedProd) continue;
          const p = prodMap.get(it.productId);
          if (!p) continue;
          const prev = prodStats.get(p.id) ?? {
            productId: p.id,
            code: p.code,
            name: p.name,
            category: p.category,
            orders: 0,
            units: 0,
            revenue: 0,
          };
          prev.orders += 1;
          prev.units += it.quantity;
          prev.revenue += Number(it.lineTotal);
          prodStats.set(p.id, prev);
        }
      }
      const productPerformance = Array.from(prodStats.values()).sort(
        (a, b) => b.revenue - a.revenue
      );

      // Salesperson leaderboard
      const repLeaderboard = allReps.map((rep) => {
        const repOrders = activeOrders.filter((o) => rep.userId && o.salesRepId === rep.userId);
        const repVisits = allVisits.filter((v) => v.salesPersonId === rep.id);
        const visitRevenue = repVisits
          .filter((v) => v.outcome === 'converted')
          .reduce((s, v) => s + Number(v.dealValue), 0);
        const orderRevenue = repOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
        const totalRepRev = orderRevenue + visitRevenue;
        const monthlyTarget = Number(rep.dailyTargetAmount) * 22;
        const targetAchievementPct =
          monthlyTarget > 0 ? Math.round((totalRepRev / monthlyTarget) * 100) : 0;
        const incentivesEarned = allIncentives
          .filter((inc) => rep.employeeId && inc.employeeId === rep.employeeId)
          .reduce((s, inc) => s + Number(inc.amount), 0);
        const openAssignments = allAssignments.filter(
          (a) => a.salesPersonId === rep.id && a.status !== 'completed'
        ).length;

        return {
          id: rep.id,
          employeeCode: rep.employeeCode,
          name: rep.name,
          phone: rep.phone,
          territory: rep.territory,
          status: rep.status,
          ordersCount: repOrders.length,
          visitsCount: repVisits.length,
          conversionsCount: repVisits.filter((v) => v.outcome === 'converted').length,
          monthlyTarget,
          achievedRevenue: totalRepRev,
          targetAchievementPct,
          incentivesEarned,
          openAssignments,
        };
      });

      const orderRows = filteredOrders.map((o) => {
        const items = (itemsByOrder.get(o.id) ?? []).map((it) => ({
          ...it,
          productName: prodMap.get(it.productId)?.name ?? 'Unknown',
          planName: planMap.get(it.planId)?.name ?? 'Unknown',
        }));
        return {
          ...o,
          customerName: custMap.get(o.customerId)?.companyName ?? 'Unknown',
          contactName: custMap.get(o.customerId)?.contactName ?? '',
          salesRepName: o.salesRepId ? userMap.get(o.salesRepId)?.name ?? 'Unassigned' : 'Unassigned',
          items,
        };
      });

      const feedbackRows = allFeedback.map((f) => ({
        ...f,
        customerName: f.customerId ? custMap.get(f.customerId)?.companyName ?? 'Customer' : 'General',
        productName: f.productId ? prodMap.get(f.productId)?.name ?? '' : '',
        salesPersonName: f.salesPersonId ? repMap.get(f.salesPersonId)?.name ?? '' : '',
      }));

      const avgRating =
        feedbackRows.length > 0
          ? Number(
              (
                feedbackRows.reduce((s, f) => s + f.rating, 0) / feedbackRows.length
              ).toFixed(1)
            )
          : 5.0;

      const assignmentRows = allAssignments.map((a) => ({
        ...a,
        salesPersonName: repMap.get(a.salesPersonId)?.name ?? 'Unknown',
        salesPersonStatus: repMap.get(a.salesPersonId)?.status ?? 'active',
        productName: prodMap.get(a.productId)?.name ?? 'Product',
        customerName: a.customerId ? custMap.get(a.customerId)?.companyName ?? '' : '',
      }));

      return {
        summary: {
          totalOrders: filteredOrders.length,
          confirmedOrders: confirmedOrders.length,
          totalRevenue,
          collectedRevenue,
          pendingReceivables,
          avgDealSize,
          conversionRate,
          activeSubscriptions: allSubs.filter((s) => s.status === 'active').length,
          avgCustomerRating: avgRating,
          feedbackCount: feedbackRows.length,
        },
        stageBreakdown,
        paymentBreakdown,
        productPerformance,
        repLeaderboard,
        orders: orderRows,
        feedback: feedbackRows,
        assignments: assignmentRows,
      };
    }
  );

  // Customer Feedback CRUD
  fastify.post(
    '/api/sales-reports/feedback',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = feedbackSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid feedback payload' });
      }
      const [created] = await db
        .insert(salesCustomerFeedback)
        .values({
          ...parsed.data,
          recordedBy: request.user.name,
        })
        .returning();
      return reply.code(201).send({ feedback: created });
    }
  );

  fastify.delete(
    '/api/sales-reports/feedback/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(salesCustomerFeedback).where(eq(salesCustomerFeedback.id, id));
      return { ok: true };
    }
  );

  // Export sales assignments for an unavailable salesperson (JSON handover package)
  fastify.get(
    '/api/sales-reports/assignments/export',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const { salesPersonId, includeCompleted } = request.query as {
        salesPersonId?: string;
        includeCompleted?: string;
      };

      const [allAssignments, allReps, allProducts, allCustomers] = await Promise.all([
        db.select().from(dailySalesAssignments).orderBy(desc(dailySalesAssignments.createdAt)),
        db.select().from(salesPersons),
        db.select().from(products),
        db.select().from(customers),
      ]);

      const repMap = new Map(allReps.map((r) => [r.id, r]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      const custMap = new Map(allCustomers.map((c) => [c.id, c]));

      let rows = allAssignments;
      if (salesPersonId && salesPersonId !== 'all') {
        rows = rows.filter((a) => a.salesPersonId === Number(salesPersonId));
      }
      if (includeCompleted !== 'true') {
        rows = rows.filter((a) => a.status !== 'completed');
      }

      const exportedTasks = rows.map((a) => ({
        sourceAssignmentId: a.id,
        assignmentDate: a.assignmentDate,
        fromSalesPersonId: a.salesPersonId,
        fromSalesPersonName: repMap.get(a.salesPersonId)?.name ?? 'Unknown',
        productId: a.productId,
        productName: prodMap.get(a.productId)?.name ?? '',
        customerId: a.customerId,
        customerName: a.customerId ? custMap.get(a.customerId)?.companyName ?? '' : '',
        targetVisits: a.targetVisits,
        targetDemos: a.targetDemos,
        targetConversions: a.targetConversions,
        status: a.status,
        notes: a.notes,
      }));

      reply.header('Content-Type', 'application/json');
      return {
        exportedAt: new Date().toISOString(),
        sourceSalesPersonId: salesPersonId ? Number(salesPersonId) : null,
        count: exportedTasks.length,
        tasks: exportedTasks,
      };
    }
  );

  // Import / Reassign sales assignments to an available salesperson
  fastify.post(
    '/api/sales-reports/assignments/import',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = importAssignmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid assignment import payload',
          details: parsed.error.flatten(),
        });
      }

      const [targetRep] = await db
        .select()
        .from(salesPersons)
        .where(eq(salesPersons.id, parsed.data.toSalesPersonId))
        .limit(1);

      if (!targetRep) {
        return reply.code(404).send({ error: 'Target salesperson not found' });
      }

      let transferredCount = 0;
      const reasonText = parsed.data.reason?.trim() || 'Reassigned due to salesperson unavailability';

      // Mode A: Direct reassignment by assignmentIds or fromSalesPersonId
      if (parsed.data.assignmentIds && parsed.data.assignmentIds.length > 0) {
        const existing = await db
          .select()
          .from(dailySalesAssignments)
          .where(inArray(dailySalesAssignments.id, parsed.data.assignmentIds));

        for (const item of existing) {
          const updatedNote = `${item.notes ? `${item.notes} | ` : ''}[Handover -> ${targetRep.name}: ${reasonText}]`;
          await db
            .update(dailySalesAssignments)
            .set({
              salesPersonId: targetRep.id,
              notes: updatedNote,
            })
            .where(eq(dailySalesAssignments.id, item.id));
          transferredCount += 1;
        }
      } else if (parsed.data.importedTasks && parsed.data.importedTasks.length > 0) {
        // Mode B: Import from exported JSON file
        for (const t of parsed.data.importedTasks) {
          await db.insert(dailySalesAssignments).values({
            assignmentDate: t.assignmentDate,
            salesPersonId: targetRep.id,
            productId: t.productId,
            customerId: t.customerId ?? null,
            targetVisits: t.targetVisits,
            targetDemos: t.targetDemos,
            targetConversions: t.targetConversions,
            status: 'assigned',
            notes: `${t.notes ? `${t.notes} | ` : ''}[Imported Handover: ${reasonText}]`,
          });
          transferredCount += 1;
        }
      } else if (parsed.data.fromSalesPersonId) {
        const existing = await db
          .select()
          .from(dailySalesAssignments)
          .where(eq(dailySalesAssignments.salesPersonId, parsed.data.fromSalesPersonId));

        const openOnes = existing.filter((a) => a.status !== 'completed');
        for (const item of openOnes) {
          const updatedNote = `${item.notes ? `${item.notes} | ` : ''}[Handover -> ${targetRep.name}: ${reasonText}]`;
          await db
            .update(dailySalesAssignments)
            .set({
              salesPersonId: targetRep.id,
              notes: updatedNote,
            })
            .where(eq(dailySalesAssignments.id, item.id));
          transferredCount += 1;
        }
      } else {
        return reply.code(400).send({
          error: 'Provide assignmentIds, importedTasks, or fromSalesPersonId',
        });
      }

      if (transferredCount > 0) {
        await sendWhatsAppNotification({
          eventType: 'task_reassigned',
          recipientRole: 'sales',
          recipientName: targetRep.name,
          recipientPhone: targetRep.phone,
          referenceCode: `HANDOVER-${targetRep.employeeCode}`,
          message: `Hi ${targetRep.name}, ${transferredCount} sales assignment(s) have been transferred to you (${reasonText}). Please check Sales Team & Field Ops in Ethertrix ERP.`,
        });
      }

      return {
        ok: true,
        transferredCount,
        assignedTo: targetRep.name,
      };
    }
  );
}
