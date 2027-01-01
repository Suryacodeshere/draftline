import { z } from 'zod';

const settings = z.object({
  GEMINI_API_KEY: z.string().trim().min(1),
  GEMINI_MODEL: z.string().trim().regex(/^gemini-[a-z0-9.-]+$/).default('gemini-3.5-flash-lite'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
});

export function loadConfig(env: NodeJS.ProcessEnv) {
  const parsed = settings.safeParse(env);
  if (!parsed.success) {
    const names = parsed.error.issues.map(i => i.path.join('.'));
    throw new Error('Missing or invalid environment settings: ' + names.join(', '));
  }
  const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: model, PORT: port, APP_HOST: host } = parsed.data;
  return { apiKey, model, port, host };
}
