import Fastify from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { config } from './config.js';
import { authPlugin } from './plugins/auth.js';
import { authRoutes } from './routes/auth.js';
import { productRoutes } from './routes/products.js';
import { customerRoutes } from './routes/customers.js';
import { salesRoutes } from './routes/sales.js';
import { subscriptionRoutes } from './routes/subscriptions.js';
import { invoiceRoutes } from './routes/invoices.js';
import { paymentRoutes } from './routes/payments.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { salesTeamRoutes } from './routes/salesTeam.js';
import { rbacRoutes } from './routes/rbac.js';
import { supportRoutes } from './routes/support.js';
import { crmRoutes } from './routes/crm.js';
import { hrRoutes } from './routes/hr.js';
import { portalRoutes } from './routes/portal.js';
import { salesReportRoutes } from './routes/salesReports.js';
import { telecallingRoutes } from './routes/telecalling.js';
import { incentiveRuleRoutes } from './routes/incentiveRules.js';
import { whatsappRoutes } from './routes/whatsapp.js';
import { complaintRoutes } from './routes/complaints.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: [config.corsOrigin, 'http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
});

await app.register(swagger, {
  openapi: {
    info: {
      title: 'ETS Sales & Product ERP API',
      description: '20-Product Multi-Plan ERP, Sales Pipeline, Invoicing & Payment Portal API',
      version: '1.0.0',
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
});

await app.register(swaggerUi, {
  routePrefix: '/docs',
});

await app.register(authPlugin);

app.get('/api/health', async () => ({
  status: 'ok',
  service: 'ets-sales-erp-api',
  timestamp: new Date().toISOString(),
}));

await app.register(authRoutes);
await app.register(productRoutes);
await app.register(customerRoutes);
await app.register(salesRoutes);
await app.register(subscriptionRoutes);
await app.register(invoiceRoutes);
await app.register(paymentRoutes);
await app.register(dashboardRoutes);
await app.register(salesTeamRoutes);
await app.register(rbacRoutes);
await app.register(supportRoutes);
await app.register(crmRoutes);
await app.register(hrRoutes);
await app.register(portalRoutes);
await app.register(salesReportRoutes);
await app.register(telecallingRoutes);
await app.register(incentiveRuleRoutes);
await app.register(whatsappRoutes);
await app.register(complaintRoutes);

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
  app.log.info(`ETS Sales ERP API listening on http://localhost:${config.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
