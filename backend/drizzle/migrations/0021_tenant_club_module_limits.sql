-- 0021_tenant_club_module_limits.sql
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS club_module_limits jsonb NOT NULL DEFAULT '[]'::jsonb;
