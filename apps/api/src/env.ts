import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  SEED_SECRET: z.string().min(32, 'SEED_SECRET must be at least 32 characters'),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  APP_VERSION: z.string().optional(),
  /** Set by Railway on every deploy. */
  RAILWAY_GIT_COMMIT_SHA: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema> & { version: string };

/** Reads and validates the environment once, failing fast with a clear message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n- ${problems.join('\n- ')}`);
  }
  const { APP_VERSION, RAILWAY_GIT_COMMIT_SHA } = parsed.data;
  return { ...parsed.data, version: APP_VERSION ?? RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev' };
}
