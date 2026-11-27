import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import jwt from '@fastify/jwt';
import { config } from '../config.js';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'sales_manager' | 'finance' | 'viewer';
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthUser;
    user: AuthUser;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (
      roles: Array<AuthUser['role']>
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export const authPlugin = fp(async (fastify: FastifyInstance) => {
  await fastify.register(jwt, {
    secret: config.jwtSecret,
    sign: { expiresIn: '7d' },
  });

  fastify.decorate(
    'authenticate',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        await request.jwtVerify();
      } catch {
        return reply.code(401).send({ error: 'Unauthorized: Invalid or missing token' });
      }
    }
  );

  fastify.decorate(
    'requireRole',
    (roles: Array<AuthUser['role']>) =>
      async (request: FastifyRequest, reply: FastifyReply) => {
        try {
          await request.jwtVerify();
        } catch {
          return reply.code(401).send({ error: 'Unauthorized: Invalid or missing token' });
        }
        if (!roles.includes(request.user.role)) {
          return reply.code(403).send({ error: 'Forbidden: Insufficient permissions' });
        }
      }
  );
});
