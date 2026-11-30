import { randomUUID } from 'node:crypto';

const CORRELATION_ID_ALLOWLIST = /^[A-Za-z0-9._:-]{1,100}$/;

export const correlationId = (request, response, next) => {
  const incoming = request.get('x-correlation-id');
  request.correlationId = incoming && CORRELATION_ID_ALLOWLIST.test(incoming) ? incoming : randomUUID();
  response.set('x-correlation-id', request.correlationId);
  next();
};
