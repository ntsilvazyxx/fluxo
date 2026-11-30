import { createHash, randomBytes } from 'node:crypto';

import { jwtVerify, SignJWT } from 'jose';

const encoder = new TextEncoder();

export const generateOpaqueToken = () => randomBytes(32).toString('base64url');

export const hashOpaqueToken = (token) =>
  createHash('sha256').update(token, 'utf8').digest('hex');

const DEFAULT_JWT_ISSUER = 'seaf-api';
const DEFAULT_JWT_AUDIENCE = 'seaf-client';

export const signAccessToken = async ({ userId, sessionId, roleCode, issuedAt, expiresAt }, config) =>
  new SignJWT({ sid: sessionId, role: roleCode })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(config?.jwtIssuer ?? DEFAULT_JWT_ISSUER)
    .setAudience(config?.jwtAudience ?? DEFAULT_JWT_AUDIENCE)
    .setSubject(userId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt ?? `${Math.min(config.accessTokenTtlSeconds ?? 900, 900)}s`)
    .sign(encoder.encode(config.jwtAccessSecret));

export const verifyAccessToken = async (token, config) => {
  const { payload } = await jwtVerify(token, encoder.encode(config.jwtAccessSecret), {
    algorithms: ['HS256'],
    issuer: config?.jwtIssuer ?? DEFAULT_JWT_ISSUER,
    audience: config?.jwtAudience ?? DEFAULT_JWT_AUDIENCE,
  });

  return payload;
};
