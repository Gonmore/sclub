import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(__dirname, '../../drizzle/migrations');

async function main() {
  const statusOnly = process.argv.includes('--status');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('sclub:migrations'))");
    if (statusOnly) {
      const res = await client.query(
        "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at"
      ).catch(() => ({ rows: [] as unknown[] }));
      console.log(JSON.stringify(res.rows, null, 2));
      return;
    }
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    console.log('Migrations applied');
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext('sclub:migrations'))").catch(() => {});
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
