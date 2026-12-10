-- 0019_attendance_location.sql
ALTER TABLE attendance_sessions
  ADD COLUMN IF NOT EXISTS location_lat numeric(9,6),
  ADD COLUMN IF NOT EXISTS location_lng numeric(9,6);

ALTER TABLE attendance_schedules
  ADD COLUMN IF NOT EXISTS location_lat numeric(9,6),
  ADD COLUMN IF NOT EXISTS location_lng numeric(9,6),
  ADD COLUMN IF NOT EXISTS geofence_radius_meters smallint;

-- make tolerance/location defaults friendlier for existing rows
ALTER TABLE attendance_sessions ALTER COLUMN geofence_radius_meters SET DEFAULT 1000;
