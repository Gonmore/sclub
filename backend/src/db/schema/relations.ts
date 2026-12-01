import { relations } from 'drizzle-orm';
import { auditLogs } from './audit.js';
import { oauthStates, refreshTokens, users } from './platform.js';
import { tenantMemberships, tenants } from './tenancy.js';

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(tenantMemberships),
  refreshTokens: many(refreshTokens),
  createdTenants: many(tenants),
  auditLogs: many(auditLogs),
}));

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  createdByUser: one(users, { fields: [tenants.createdBy], references: [users.id] }),
  memberships: many(tenantMemberships),
  auditLogs: many(auditLogs),
}));

export const tenantMembershipsRelations = relations(tenantMemberships, ({ one }) => ({
  tenant: one(tenants, { fields: [tenantMemberships.tenantId], references: [tenants.id] }),
  user: one(users, { fields: [tenantMemberships.userId], references: [users.id] }),
}));

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, { fields: [refreshTokens.userId], references: [users.id] }),
}));

export const oauthStatesRelations = relations(oauthStates, ({ }) => ({}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  tenant: one(tenants, { fields: [auditLogs.tenantId], references: [tenants.id] }),
  actorUser: one(users, { fields: [auditLogs.actorUserId], references: [users.id] }),
}));
