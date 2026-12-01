import { lt } from 'drizzle-orm';
import { db } from '../db/client.js';
import { oauthStates } from '../db/schema/index.js';
import { withAdvisoryLock } from '../lib/locks.js';

export async function purgeOauthStates() {
  return withAdvisoryLock('sclub:maintenance:purgeOauth', async () => {
    const res = await db.delete(oauthStates).where(lt(oauthStates.expiresAt, new Date())).returning({ id: oauthStates.id });
    return { deleted: res.length };
  });
}