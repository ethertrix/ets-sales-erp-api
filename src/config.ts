import 'dotenv/config';

export const config = {
  port: Number(process.env.API_PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://postgres:postgres@localhost:5432/ets_sales_erp',
  jwtSecret:
    process.env.JWT_SECRET ?? 'ets-sales-erp-super-secret-change-in-production',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
};
