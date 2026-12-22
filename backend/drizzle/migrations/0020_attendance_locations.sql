-- 0020_attendance_locations.sql
CREATE TABLE IF NOT EXISTS attendance_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL,
  location_lat numeric(9,6) NOT NULL,
  location_lng numeric(9,6) NOT NULL,
  geofence_radius_meters smallint NOT NULL DEFAULT 1000,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_locations_radius_chk CHECK (geofence_radius_meters >= 50 AND geofence_radius_meters <= 1000)
);
CREATE INDEX IF NOT EXISTS attendance_locations_club_idx ON attendance_locations(club_id, is_active);

ALTER TABLE attendance_sessions
  ADD COLUMN IF NOT EXISTS location_name varchar(120),
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES attendance_locations(id) ON DELETE SET NULL;

ALTER TABLE attendance_schedules
  ADD COLUMN IF NOT EXISTS location_name varchar(120),
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES attendance_locations(id) ON DELETE SET NULL;
