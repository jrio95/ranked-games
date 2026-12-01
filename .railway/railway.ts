import {
  defineRailway,
  github,
  group,
  postgres,
  preserve,
  project,
  redis,
  service,
} from 'railway/iac';

/**
 * Railway infrastructure for Ranked Games, as code.
 * Preview with `railway config plan`, apply with `railway config apply`.
 * SEED_SECRET and CORS_ORIGINS are set once in Railway and preserved here.
 */
export default defineRailway(() => {
  const db = postgres('postgres');
  const cache = redis('redis');

  const api = service('api', {
    source: github('jrio95/ranked-games', { branch: 'main' }),
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: 'apps/api/Dockerfile',
      watchPatterns: ['apps/api/**', 'packages/**', 'pnpm-lock.yaml'],
    },
    preDeploy: 'node dist/migrate.js',
    healthcheck: '/health',
    healthcheckTimeout: 60,
    env: {
      NODE_ENV: 'production',
      DATABASE_URL: db.env.DATABASE_URL,
      REDIS_URL: cache.env.REDIS_URL,
      SEED_SECRET: preserve(),
      CORS_ORIGINS: preserve(),
    },
  });

  const backend = group('Backend', [db, cache, api]);

  return project('ranked-games', { resources: [backend] });
});
