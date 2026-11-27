import type { FastifyInstance } from 'fastify';
import { desc } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  products,
  productPlans,
  customers,
  salesOrders,
  subscriptions,
  invoices,
  payments,
  salesPersons,
  fieldVisits,
  crmLeads,
  productInquiries,
  customerTempLogins,
} from '../db/schema.js';

export async function dashboardRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/dashboard',
    { preHandler: [fastify.authenticate] },
    async () => {
      const [
        allProducts,
        allPlans,
        allCustomers,
        allOrders,
        allSubs,
        allInvoices,
        allPayments,
        allReps,
        allVisits,
        allLeads,
        allInquiries,
        allTempLogins,
      ] = await Promise.all([
        db.select().from(products),
        db.select().from(productPlans),
        db.select().from(customers),
        db.select().from(salesOrders).orderBy(desc(salesOrders.createdAt)),
        db.select().from(subscriptions),
        db.select().from(invoices),
        db.select().from(payments).orderBy(desc(payments.paidAt)),
        db.select().from(salesPersons),
        db.select().from(fieldVisits),
        db.select().from(crmLeads),
        db.select().from(productInquiries).orderBy(desc(productInquiries.createdAt)),
        db.select().from(customerTempLogins),
      ]);

      const totalRevenue = allPayments
        .filter((p) => p.status === 'completed')
        .reduce((sum, p) => sum + Number(p.amount), 0);

      const pendingReceivables = allInvoices
        .filter((i) => i.status === 'issued' || i.status === 'partial' || i.status === 'overdue')
        .reduce((sum, i) => sum + (Number(i.totalAmount) - Number(i.paidAmount)), 0);

      const mrr = allSubs
        .filter((s) => s.status === 'active')
        .reduce((sum, s) => {
          const price = Number(s.unitPrice) * s.seats;
          if (s.billingCycle === 'monthly') return sum + price;
          if (s.billingCycle === 'quarterly') return sum + price / 3;
          return sum + price / 12;
        }, 0);

      const pipelineValue = allOrders
        .filter((o) => o.stage === 'lead' || o.stage === 'quote' || o.stage === 'negotiation')
        .reduce((sum, o) => sum + Number(o.totalAmount), 0);

      const custMap = new Map(allCustomers.map((c) => [c.id, c]));
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));

      // Revenue by product category (based on active subscriptions annualized)
      const categoryRevenue = new Map<string, number>();
      for (const s of allSubs) {
        if (s.status === 'active' || s.status === 'trialing') {
          const prod = prodMap.get(s.productId);
          const cat = prod?.category ?? 'Other';
          const annual =
            s.billingCycle === 'monthly'
              ? Number(s.unitPrice) * 12 * s.seats
              : s.billingCycle === 'quarterly'
                ? Number(s.unitPrice) * 4 * s.seats
                : Number(s.unitPrice) * s.seats;
          categoryRevenue.set(cat, (categoryRevenue.get(cat) ?? 0) + annual);
        }
      }

      const recentPayments = allPayments.slice(0, 6).map((p) => ({
        ...p,
        customerName: custMap.get(p.customerId)?.companyName ?? 'Unknown',
      }));

      const recentSales = allOrders.slice(0, 6).map((o) => ({
        ...o,
        customerName: custMap.get(o.customerId)?.companyName ?? 'Unknown',
      }));

      const totalDemosGiven = allVisits.filter((v) => v.demoGiven).length;
      const totalFieldConversions = allVisits.filter((v) => v.outcome === 'converted').length;
      const fieldRevenueClosed = allVisits.reduce((s, v) => s + Number(v.dealValue), 0);
      const totalCommissions = allVisits.reduce((s, v) => s + Number(v.commissionEarned), 0);
      const openCrmValue = allLeads
        .filter((l) => !['won', 'lost'].includes(l.stage))
        .reduce((s, l) => s + Number(l.estimatedValue), 0);
      const activeTempLogins = allTempLogins.filter(
        (t) =>
          t.approvalStatus === 'approved' &&
          !t.isRevoked &&
          Boolean(t.expiresAt) &&
          new Date(t.expiresAt!).getTime() > Date.now()
      ).length;

      return {
        kpis: {
          totalProducts: allProducts.length,
          totalPlans: allPlans.length,
          totalCustomers: allCustomers.length,
          activeSubscriptions: allSubs.filter((s) => s.status === 'active').length,
          totalRevenue,
          mrr,
          arr: mrr * 12,
          pendingReceivables,
          pipelineValue,
        },
        salesCritical: {
          fieldReps: allReps.length,
          totalVisits: allVisits.length,
          totalDemosGiven,
          totalFieldConversions,
          conversionRate:
            allVisits.length > 0
              ? Math.round((totalFieldConversions / allVisits.length) * 100)
              : 0,
          fieldRevenueClosed,
          totalCommissions,
          openCrmLeads: allLeads.filter((l) => !['won', 'lost'].includes(l.stage)).length,
          openCrmValue,
          newInquiries: allInquiries.filter((i) => i.status === 'new').length,
          activeTempLogins,
        },
        recentInquiries: allInquiries.slice(0, 5).map((inq) => ({
          ...inq,
          productName: inq.productId ? prodMap.get(inq.productId)?.name ?? 'General' : 'General',
        })),
        categoryBreakdown: Array.from(categoryRevenue.entries())
          .map(([category, annualValue]) => ({ category, annualValue }))
          .sort((a, b) => b.annualValue - a.annualValue),
        recentPayments,
        recentSales,
      };
    }
  );
}
