import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';

export async function withAdvisoryLock<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
  const lock = await db.execute(sql`SELECT pg_try_advisory_lock(hashtext(${key})) AS locked`);
  const locked = Boolean((lock.rows[0] as any)?.locked);
  if (!locked) return null;
  try {
    return await fn();
  } finally {
    await db.execute(sql`SELECT pg_advisory_unlock(hashtext(${key}))`).catch(() => {});
  }
}
