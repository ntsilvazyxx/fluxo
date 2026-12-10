import { z } from 'zod';
import { userPasswordSchema } from '../auth/auth.schemas.js';

const roles = z.enum(['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']);
const linkKinds = z.enum(['member', 'manager']);
const uuid = z.string().uuid();

export const listUsersSchema = z.object({ body: z.object({}), params: z.object({}), query: z.object({ q: z.string().max(160).optional() }) });
export const userIdSchema = z.object({ body: z.object({}), params: z.object({ id: uuid }), query: z.object({}) });
export const createUserSchema = z.object({
  body: z.object({
    name: z.string().trim().min(3).max(160),
    email: z.string().email().max(254),
    password: userPasswordSchema,
    roleCode: roles,
    teamId: uuid.optional(),
    teamLinkKind: linkKinds.optional(),
  }),
  params: z.object({}), query: z.object({}),
});
export const teamImpactSchema = z.object({
  body: z.object({}),
  params: z.object({ id: uuid }),
  query: z.object({ sourceLinkId: uuid.optional(), targetTeamId: uuid.optional() }),
});
export const addUserTeamLinkSchema = z.object({
  body: z.object({
    teamId: uuid,
    kind: linkKinds.default('member'),
    reason: z.string().trim().min(5).max(1000).optional(),
  }),
  params: z.object({ id: uuid }),
  query: z.object({}),
});
export const transferUserTeamSchema = z.object({
  body: z.object({
    sourceLinkId: uuid.optional(),
    targetTeamId: uuid.nullable().optional(),
    targetKind: linkKinds.optional(),
    reason: z.string().trim().min(5).max(1000).optional(),
  }).refine(
    (v) => Boolean(v.sourceLinkId || v.targetTeamId),
    'Informe o vínculo de origem ou a equipe de destino.',
  ),
  params: z.object({ id: uuid }),
  query: z.object({}),
});
export const updateUserSchema = z.object({
  body: z.object({
    name: z.string().trim().min(3).max(160).optional(),
    email: z.string().trim().email().max(254).optional(),
    roleCode: roles.optional(),
    isActive: z.boolean().optional(),
    reason: z.string().trim().min(5).max(1000),
  }).refine(
    (value) => value.name !== undefined || value.email !== undefined || value.roleCode !== undefined || value.isActive !== undefined,
    'Informe uma alteração.',
  ),
  params: z.object({ id: uuid }), query: z.object({}),
});
export const adminRecoverySchema = z.object({
  body: z.strictObject({ reason: z.string().trim().min(5).max(1000) }),
  params: z.object({ id: uuid }), query: z.object({}),
});
