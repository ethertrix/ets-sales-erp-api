import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { products, productPlans } from '../db/schema.js';

const liveProjectSchema = z.object({
  title: z.string().min(1),
  url: z.string().min(3),
  client: z.string().optional(),
});

const createPlanSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  description: z.string().min(2),
  monthlyPrice: z.coerce.number().nonnegative(),
  quarterlyPrice: z.coerce.number().nonnegative(),
  annualPrice: z.coerce.number().nonnegative(),
  setupFee: z.coerce.number().nonnegative().default(0),
  maxUsers: z.coerce.number().int().positive().default(5),
  maxBranches: z.coerce.number().int().positive().default(1),
  features: z.array(z.string()).default([]),
  demoUrl: z.string().optional().nullable(),
  demoVideoUrl: z.string().optional().nullable(),
  liveProjects: z.array(liveProjectSchema).default([]),
  isPopular: z.boolean().default(false),
});

const createProductSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  category: z.string().min(2),
  parentCategory: z.string().default('Web Application'),
  subCategory: z.string().default('Business ERP'),
  platformTags: z.array(z.string()).default(['Web Application']),
  thumbnailUrl: z.string().optional().nullable(),
  shortFocus: z.string().min(2),
  description: z.string().min(4),
  modules: z.array(z.string()).default([]),
  iconName: z.string().default('Layers'),
  plans: z.array(createPlanSchema).min(1),
});

export async function productRoutes(fastify: FastifyInstance) {
  fastify.get('/api/products', async (request) => {
    const { category, q } = request.query as { category?: string; q?: string };

    const allProducts = await db
      .select()
      .from(products)
      .orderBy(asc(products.sortOrder), asc(products.id));

    const allPlans = await db
      .select()
      .from(productPlans)
      .orderBy(asc(productPlans.monthlyPrice));

    const plansByProduct = new Map<number, typeof allPlans>();
    for (const plan of allPlans) {
      const list = plansByProduct.get(plan.productId) ?? [];
      list.push(plan);
      plansByProduct.set(plan.productId, list);
    }

    let result = allProducts.map((p) => ({
      ...p,
      plans: plansByProduct.get(p.id) ?? [],
    }));

    if (category && category !== 'all') {
      result = result.filter(
        (p) => p.category.toLowerCase() === category.toLowerCase()
      );
    }

    if (q && q.trim()) {
      const term = q.trim().toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(term) ||
          p.shortFocus.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          p.code.toLowerCase().includes(term)
      );
    }

    const categories = Array.from(new Set(allProducts.map((p) => p.category))).sort();

    return { products: result, categories, total: result.length };
  });

  fastify.get('/api/products/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const productId = Number(id);
    if (Number.isNaN(productId)) {
      return reply.code(400).send({ error: 'Invalid product ID' });
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return reply.code(404).send({ error: 'Product not found' });
    }

    const plans = await db
      .select()
      .from(productPlans)
      .where(eq(productPlans.productId, productId))
      .orderBy(asc(productPlans.monthlyPrice));

    return { product: { ...product, plans } };
  });

  fastify.post(
    '/api/products',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const parsed = createProductSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid product payload',
          details: parsed.error.flatten(),
        });
      }

      const slug = parsed.data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      const result = await db.transaction(async (tx) => {
        const [product] = await tx
          .insert(products)
          .values({
            code: parsed.data.code.toUpperCase(),
            name: parsed.data.name,
            slug: `${slug}-${Date.now().toString().slice(-4)}`,
            category: parsed.data.category,
            parentCategory: parsed.data.parentCategory,
            subCategory: parsed.data.subCategory,
            platformTags: parsed.data.platformTags,
            thumbnailUrl: parsed.data.thumbnailUrl ?? null,
            shortFocus: parsed.data.shortFocus,
            description: parsed.data.description,
            modules: parsed.data.modules,
            iconName: parsed.data.iconName,
            sortOrder: 99,
          })
          .returning();

        const createdPlans = [];
        for (const p of parsed.data.plans) {
          const [plan] = await tx
            .insert(productPlans)
            .values({
              productId: product.id,
              name: p.name,
              code: p.code.toUpperCase(),
              description: p.description,
              monthlyPrice: p.monthlyPrice.toFixed(2),
              quarterlyPrice: p.quarterlyPrice.toFixed(2),
              annualPrice: p.annualPrice.toFixed(2),
              setupFee: p.setupFee.toFixed(2),
              maxUsers: p.maxUsers,
              maxBranches: p.maxBranches,
              features: p.features,
              demoUrl: p.demoUrl ?? null,
              demoVideoUrl: p.demoVideoUrl ?? null,
              liveProjects: p.liveProjects ?? [],
              isPopular: p.isPopular,
            })
            .returning();
          createdPlans.push(plan);
        }

        return { product: { ...product, plans: createdPlans } };
      });

      return reply.code(201).send(result);
    }
  );

  fastify.post(
    '/api/products/:id/plans',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const productId = Number(id);
      const parsed = createPlanSchema.safeParse(request.body);
      if (!parsed.success || Number.isNaN(productId)) {
        return reply.code(400).send({ error: 'Invalid plan payload' });
      }

      const [plan] = await db
        .insert(productPlans)
        .values({
          productId,
          name: parsed.data.name,
          code: parsed.data.code.toUpperCase(),
          description: parsed.data.description,
          monthlyPrice: parsed.data.monthlyPrice.toFixed(2),
          quarterlyPrice: parsed.data.quarterlyPrice.toFixed(2),
          annualPrice: parsed.data.annualPrice.toFixed(2),
          setupFee: parsed.data.setupFee.toFixed(2),
          maxUsers: parsed.data.maxUsers,
          maxBranches: parsed.data.maxBranches,
          features: parsed.data.features,
          demoUrl: parsed.data.demoUrl ?? null,
          demoVideoUrl: parsed.data.demoVideoUrl ?? null,
          liveProjects: parsed.data.liveProjects ?? [],
          isPopular: parsed.data.isPopular,
        })
        .returning();

      return reply.code(201).send({ plan });
    }
  );

  fastify.patch(
    '/api/products/:id',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = createProductSchema.omit({ plans: true }).partial().safeParse(request.body);
      if (!parsed.success || Number.isNaN(id)) {
        return reply.code(400).send({ error: 'Invalid product update payload' });
      }
      const [updated] = await db
        .update(products)
        .set(parsed.data)
        .where(eq(products.id, id))
        .returning();
      if (!updated) return reply.code(404).send({ error: 'Product not found' });
      return { product: updated };
    }
  );

  fastify.delete(
    '/api/products/:id',
    { preHandler: [fastify.requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (Number.isNaN(id)) return reply.code(400).send({ error: 'Invalid ID' });
      try {
        await db.delete(products).where(eq(products.id, id));
        return { ok: true };
      } catch {
        return reply.code(409).send({ error: 'Cannot delete product with active orders or subscriptions' });
      }
    }
  );

  fastify.patch(
    '/api/plans/:planId',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const planId = Number((request.params as { planId: string }).planId);
      const parsed = createPlanSchema.partial().safeParse(request.body);
      if (!parsed.success || Number.isNaN(planId)) {
        return reply.code(400).send({ error: 'Invalid plan update payload' });
      }
      const patch: Record<string, unknown> = { ...parsed.data };
      if (parsed.data.monthlyPrice !== undefined) patch.monthlyPrice = parsed.data.monthlyPrice.toFixed(2);
      if (parsed.data.quarterlyPrice !== undefined) patch.quarterlyPrice = parsed.data.quarterlyPrice.toFixed(2);
      if (parsed.data.annualPrice !== undefined) patch.annualPrice = parsed.data.annualPrice.toFixed(2);
      if (parsed.data.setupFee !== undefined) patch.setupFee = parsed.data.setupFee.toFixed(2);
      if (parsed.data.code !== undefined) patch.code = parsed.data.code.toUpperCase();

      const [plan] = await db
        .update(productPlans)
        .set(patch)
        .where(eq(productPlans.id, planId))
        .returning();
      if (!plan) return reply.code(404).send({ error: 'Plan not found' });
      return { plan };
    }
  );

  fastify.delete(
    '/api/plans/:planId',
    { preHandler: [fastify.requireRole(['admin', 'sales_manager'])] },
    async (request, reply) => {
      const planId = Number((request.params as { planId: string }).planId);
      if (Number.isNaN(planId)) return reply.code(400).send({ error: 'Invalid plan ID' });
      try {
        await db.delete(productPlans).where(eq(productPlans.id, planId));
        return { ok: true };
      } catch {
        return reply.code(409).send({ error: 'Cannot delete plan used in existing sales orders or subscriptions' });
      }
    }
  );
}
