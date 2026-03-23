import type { Request } from 'express';
import type { Council } from '../db/schema.js';
import { env } from '../config/env.js';
import { bearerToken } from '../lib/auth.js';

export function isAdmin(req: Request): boolean {
  if (!env.ADMIN_TOKEN) return true;
  const token = bearerToken(req);
  return Boolean(token && token === env.ADMIN_TOKEN);
}

export function isHost(req: Request, council: Council): boolean {
  const token = bearerToken(req);
  return Boolean(token && token === council.hostToken);
}
