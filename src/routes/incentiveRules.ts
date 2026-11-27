import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  employees,
  fieldVisits,
  hrIncentives,
  incentiveRules,
  salesOrders,
  salesPersons,
} from '../db/schema.js';
import { sendWhatsAppNotification } from '../services/whatsapp.js';

const ruleSchema = z.object({
  name: z.string().min(2),
  description: z.string().min(4),
  ruleType: z.enum(['percentage_of_sales', 'flat_bonus', 'tiered_slab']).default('tiered_slab'),
  minTargetPercent: z.coerce.number().nonnegative().default(80),
  maxTargetPercent: z.coerce.number().nonnegative().optional().nullable(),
  minSalesAmount: z.coerce.number().nonnegative().default(0),
  incentivePercent: z.coerce.number().nonnegative().max(50).default(5),
  flatBonusAmount: z.coerce.number().nonnegative().default(0),
  appliesToRole: z.enum(['sales_rep', 'telecaller', 'all']).default('sales_rep'),
  isActive: z.boolean().default(true),
});

async function ensureIncentiveRulesSeeded() {
  const [{ value }] = await db.select({ value: count() }).from(incentiveRules);
  if (value > 0) return;

  await db.insert(incentiveRules).values([
    {
      name: 'Bronze Target Slab (80% - 99%)',
      description: '2% commission on closed sales when achieving 80% to 99% of monthly target.',
      ruleType: 'tiered_slab',
      minTargetPercent: '80.00',
      maxTargetPercent: '99.99',
      minSalesAmount: '50000.00',
      incentivePercent: '2.00',
      flatBonusAmount: '2000.00',
      appliesToRole: 'sales_rep',
      isActive: true,
    },
    {
      name: 'Gold Target Achiever (100% - 119%)',
      description: '5% commission + Rs. 5,000 bonus upon achieving 100% to 119% of monthly target.',
      ruleType: 'tiered_slab',
      minTargetPercent: '100.00',
      maxTargetPercent: '119.99',
      minSalesAmount: '100000.00',
      incentivePercent: '5.00',
      flatBonusAmount: '5000.00',
      appliesToRole: 'sales_rep',
      isActive: true,
    },
    {
      name: 'Platinum Super Achiever (120%+)',
      description: '8% commission + Rs. 12,000 bonus for exceeding 120% of monthly sales target.',
      ruleType: 'tiered_slab',
      minTargetPercent: '120.00',
      maxTargetPercent: null,
      minSalesAmount: '150000.00',
      incentivePercent: '8.00',
      flatBonusAmount: '12000.00',
      appliesToRole: 'sales_rep',
      isActive: true,
    },
  ]);
}

export async function incentiveRuleRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/incentive-rules',
    { preHandler: [fastify.authenticate] },
    async () => {
      await ensureIncentiveRulesSeeded();
      const rules = await db
        .select()
        .from(incentiveRules)
        .orderBy(desc(incentiveRules.minTargetPercent));
      return { rules };
    }
  );

  fastify.post(
    '/api/incentive-rules',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const parsed = ruleSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid incentive rule payload' });
      }
      const [rule] = await db
        .insert(incentiveRules)
        .values({
          name: parsed.data.name,
          description: parsed.data.description,
          ruleType: parsed.data.ruleType,
          minTargetPercent: parsed.data.minTargetPercent.toFixed(2),
          maxTargetPercent:
            parsed.data.maxTargetPercent != null
              ? parsed.data.maxTargetPercent.toFixed(2)
              : null,
          minSalesAmount: parsed.data.minSalesAmount.toFixed(2),
          incentivePercent: parsed.data.incentivePercent.toFixed(2),
          flatBonusAmount: parsed.data.flatBonusAmount.toFixed(2),
          appliesToRole: parsed.data.appliesToRole,
          isActive: parsed.data.isActive,
        })
        .returning();
      return reply.code(201).send({ rule });
    }
  );

  fastify.patch(
    '/api/incentive-rules/:id',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = ruleSchema.partial().safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) {
        return reply.code(400).send({ error: 'Invalid rule update payload' });
      }

      const updateValues: Record<string, unknown> = {};
      if (parsed.data.name !== undefined) updateValues.name = parsed.data.name;
      if (parsed.data.description !== undefined) updateValues.description = parsed.data.description;
      if (parsed.data.ruleType !== undefined) updateValues.ruleType = parsed.data.ruleType;
      if (parsed.data.minTargetPercent !== undefined)
        updateValues.minTargetPercent = parsed.data.minTargetPercent.toFixed(2);
      if (parsed.data.maxTargetPercent !== undefined)
        updateValues.maxTargetPercent =
          parsed.data.maxTargetPercent != null
            ? parsed.data.maxTargetPercent.toFixed(2)
            : null;
      if (parsed.data.minSalesAmount !== undefined)
        updateValues.minSalesAmount = parsed.data.minSalesAmount.toFixed(2);
      if (parsed.data.incentivePercent !== undefined)
        updateValues.incentivePercent = parsed.data.incentivePercent.toFixed(2);
      if (parsed.data.flatBonusAmount !== undefined)
        updateValues.flatBonusAmount = parsed.data.flatBonusAmount.toFixed(2);
      if (parsed.data.appliesToRole !== undefined)
        updateValues.appliesToRole = parsed.data.appliesToRole;
      if (parsed.data.isActive !== undefined) updateValues.isActive = parsed.data.isActive;

      const [rule] = await db
        .update(incentiveRules)
        .set(updateValues)
        .where(eq(incentiveRules.id, id))
        .returning();

      if (!rule) return reply.code(404).send({ error: 'Rule not found' });
      return { rule };
    }
  );

  fastify.delete(
    '/api/incentive-rules/:id',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      await db.delete(incentiveRules).where(eq(incentiveRules.id, id));
      return { ok: true };
    }
  );

  // Auto-calculate incentives on sales targets using active Admin rules
  fastify.post(
    '/api/incentive-rules/auto-calculate',
    { preHandler: [fastify.requireRole(['admin', 'finance'])] },
    async (request, reply) => {
      await ensureIncentiveRulesSeeded();

      const parsed = z
        .object({
          month: z.string().regex(/^\d{4}-\d{2}$/),
          saveToHrIncentives: z.boolean().default(false),
        })
        .safeParse(request.body);

      if (!parsed.success) {
        return reply.code(400).send({ error: 'Provide month as YYYY-MM' });
      }

      const { month, saveToHrIncentives } = parsed.data;

      const [rules, reps, orders, visits, allEmployees] = await Promise.all([
        db.select().from(incentiveRules),
        db.select().from(salesPersons),
        db.select().from(salesOrders),
        db.select().from(fieldVisits),
        db.select().from(employees),
      ]);

      const activeRules = rules
        .filter((r) => r.isActive)
        .sort((a, b) => Number(b.minTargetPercent) - Number(a.minTargetPercent));

      const empByEmail = new Map(allEmployees.map((e) => [e.email.toLowerCase(), e]));
      const results = [];

      for (const rep of reps) {
        const monthlyTarget = Number(rep.dailyTargetAmount) * 22;

        const repOrders = orders.filter((o) => {
          const orderMonth = new Date(o.createdAt).toISOString().slice(0, 7);
          return (
            orderMonth === month &&
            o.stage === 'confirmed' &&
            rep.userId &&
            o.salesRepId === rep.userId
          );
        });
        const repVisits = visits.filter(
          (v) =>
            v.salesPersonId === rep.id &&
            v.visitDate.startsWith(month) &&
            v.outcome === 'converted'
        );

        const achievedSales =
          repOrders.reduce((s, o) => s + Number(o.totalAmount), 0) +
          repVisits.reduce((s, v) => s + Number(v.dealValue), 0);

        const achievementPct =
          monthlyTarget > 0 ? Number(((achievedSales / monthlyTarget) * 100).toFixed(1)) : 0;

        const matchedRule =
          activeRules.find((r) => {
            const minPct = Number(r.minTargetPercent);
            const maxPct = r.maxTargetPercent != null ? Number(r.maxTargetPercent) : Infinity;
            const minSales = Number(r.minSalesAmount);
            return (
              achievementPct >= minPct &&
              achievementPct <= maxPct &&
              achievedSales >= minSales
            );
          }) ?? null;

        let calculatedAmount = 0;
        if (matchedRule) {
          const pctBonus = (achievedSales * Number(matchedRule.incentivePercent)) / 100;
          const flatBonus = Number(matchedRule.flatBonusAmount);
          calculatedAmount = Number((pctBonus + flatBonus).toFixed(2));
        }

        const emp =
          (rep.employeeId
            ? allEmployees.find((e) => e.id === rep.employeeId)
            : undefined) ?? empByEmail.get(rep.email.toLowerCase());

        let savedIncentiveId: number | null = null;
        if (saveToHrIncentives && calculatedAmount > 0 && emp && matchedRule) {
          const [createdInc] = await db
            .insert(hrIncentives)
            .values({
              employeeId: emp.id,
              title: `Auto-Incentive (${month}): ${matchedRule.name}`,
              category: 'sales_bonus',
              amount: calculatedAmount.toFixed(2),
              awardMonth: month,
              status: 'approved',
              notes: `Target: Rs.${monthlyTarget.toLocaleString('en-IN')}, Achieved: Rs.${achievedSales.toLocaleString('en-IN')} (${achievementPct}%)`,
            })
            .returning();
          savedIncentiveId = createdInc.id;

          await sendWhatsAppNotification({
            eventType: achievementPct >= 100 ? 'target_achieved' : 'incentive_calculated',
            recipientRole: 'sales',
            recipientName: rep.name,
            recipientPhone: rep.phone,
            referenceCode: `INC-${month}-${rep.employeeCode}`,
            message: `Congrats ${rep.name}! For ${month}, you achieved ${achievementPct}% (Rs.${achievedSales.toLocaleString('en-IN')}) against target Rs.${monthlyTarget.toLocaleString('en-IN')}. Auto-calculated incentive: Rs.${calculatedAmount.toLocaleString('en-IN')} (${matchedRule.name}).`,
          });
        }

        results.push({
          salesPersonId: rep.id,
          employeeId: emp?.id ?? null,
          employeeCode: rep.employeeCode,
          name: rep.name,
          phone: rep.phone,
          monthlyTarget,
          achievedSales,
          achievementPct,
          matchedRuleName: matchedRule?.name ?? 'Below threshold',
          calculatedAmount,
          savedIncentiveId,
        });
      }

      return { month, saved: saveToHrIncentives, calculations: results };
    }
  );
}
