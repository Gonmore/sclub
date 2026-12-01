import { db } from '../db/client.js';
import { auditLogs } from '../db/schema/audit.js';

export async function audit(input: {
  tenantId?: string | null;
  clubId?: string | null;
  actorType: 'user' | 'athlete' | 'system';
  actorUserId?: string | null;
  actorAthleteId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}, executor: any = db) {
  await executor.insert(auditLogs).values({
    tenantId: input.tenantId ?? null,
    clubId: input.clubId ?? null,
    actorType: input.actorType,
    actorUserId: input.actorUserId ?? null,
    actorAthleteId: input.actorAthleteId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    before: (input.before as any) ?? null,
    after: (input.after as any) ?? null,
    ip: input.ip ?? null,
  });
}