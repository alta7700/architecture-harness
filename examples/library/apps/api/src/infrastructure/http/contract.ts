import { OpenAPIHono, z } from '@hono/zod-openapi';
import { HTTPException } from 'hono/http-exception';

// PostgreSQL text identifiers cannot contain a zero byte.
export const id = z
  .string()
  .min(1)
  .max(64)
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the public ID contract excludes the PostgreSQL NUL byte.
  .regex(/^[^\u0000]+$/);
export const message = <T extends z.ZodType>(code: T) => z.object({ code });
export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { 'application/json': { schema } },
  description
});
export const readFailure = json(message(z.literal('SERVICE_UNAVAILABLE')), 'Cannot read this resource');

export function createRouter() {
  const api = new OpenAPIHono({
    defaultHook: (validation, c) => {
      if (!validation.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
    }
  });
  api.onError((error, c) => {
    if (error instanceof HTTPException && error.status === 400)
      return c.json({ code: 'INVALID_REQUEST' }, 400);
    console.error(error);
    return c.json({ code: 'SERVICE_UNAVAILABLE' }, 500);
  });
  return api;
}
