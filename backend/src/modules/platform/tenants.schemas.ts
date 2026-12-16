import { z } from 'zod';

export const createTenantSchema = z.object({
  name: z.string().min(2).max(160),
  slug: z.string().min(3).max(80).regex(/^[a-z0-9-]+$/),
  maxClubs: z.number().int().min(1),
  maxModulesPerClub: z.number().int().min(0).max(3),
  clubModuleLimits: z.array(z.object({ maxModules: z.number().int().min(0).max(3) })).optional(),
  currency: z.string().length(3).optional(),
  timezone: z.string().optional(),
  locale: z.string().optional(),
  contactEmail: z.string().email().optional(),
  owner: z.object({
    email: z.string().email(),
    fullName: z.string().min(2).max(160),
    password: z.string().min(8).optional(),
  }),
});

export const patchTenantSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  status: z.enum(['active', 'suspended', 'archived']).optional(),
  maxClubs: z.number().int().min(1).optional(),
  maxModulesPerClub: z.number().int().min(0).max(3).optional(),
  clubModuleLimits: z.array(z.object({ maxModules: z.number().int().min(0).max(3) })).optional(),
  contactEmail: z.string().email().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export const extendLicenseSchema = z.object({
  days: z.number().int().positive().max(3650),
});

export const setClubModulesSchema = z.object({
  modules: z.array(z.enum(['attendance', 'finance', 'history'])),
});

export const addAdminSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(160),
  role: z.enum(['owner', 'admin']),
  password: z.string().min(8).optional(),
});

export const resetPasswordSchema = z.object({
  temporaryPassword: z.string().min(8),
});
