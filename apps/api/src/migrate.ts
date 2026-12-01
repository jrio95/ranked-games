import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './db/client';

/** Applies pending SQL migrations. Railway runs it before each deploy. */
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), '../drizzle');
const database = createDb(url);
try {
  await migrate(database.db, { migrationsFolder });
  console.log(JSON.stringify({ level: 'info', msg: 'migrations applied', migrationsFolder }));
} finally {
  await database.close();
}
