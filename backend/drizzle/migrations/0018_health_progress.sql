-- 0018_health_progress.sql

ALTER TABLE injuries ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE injuries ADD COLUMN IF NOT EXISTS cleared_notes text;
ALTER TABLE injuries ADD COLUMN IF NOT EXISTS custom_name varchar(120);
ALTER TABLE injuries ADD COLUMN IF NOT EXISTS catalog_key varchar(80);

CREATE TABLE IF NOT EXISTS health_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  athlete_id uuid NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  measured_on date NOT NULL,
  height_cm numeric(5,1),
  weight_kg numeric(5,2),
  body_fat_pct numeric(5,2),
  bmi numeric(5,2),
  resting_hr_bpm smallint,
  recovery_hr_bpm smallint,
  systolic_bp smallint,
  diastolic_bp smallint,
  waist_cm numeric(5,1),
  notes text,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS health_measurements_athlete_idx ON health_measurements(athlete_id, measured_on DESC);

CREATE TABLE IF NOT EXISTS injury_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  club_id uuid REFERENCES clubs(id) ON DELETE CASCADE,
  discipline_id uuid,
  code varchar(60) NOT NULL,
  name varchar(120) NOT NULL,
  body_part varchar(60),
  default_severity varchar(20),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS injury_catalog_scope_code_uq ON injury_catalog(coalesce(club_id,'00000000-0000-0000-0000-000000000000'::uuid), code);

CREATE TABLE IF NOT EXISTS injury_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  injury_id uuid NOT NULL REFERENCES injuries(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES files(id) ON DELETE RESTRICT,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS injury_attachments_injury_idx ON injury_attachments(injury_id);

DO $$ BEGIN
  CREATE TYPE performance_context AS ENUM ('preseason','regular','offseason');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE performance_direction AS ENUM ('higher_better','lower_better');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS performance_metric_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  club_id uuid REFERENCES clubs(id) ON DELETE CASCADE,
  key varchar(80) NOT NULL,
  name varchar(120) NOT NULL,
  unit varchar(30) NOT NULL,
  direction performance_direction NOT NULL,
  category varchar(40) NOT NULL DEFAULT 'custom',
  capture_fields jsonb NOT NULL DEFAULT '{"value":true}'::jsonb,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS perf_metric_defs_scope_key_uq ON performance_metric_definitions(coalesce(club_id,'00000000-0000-0000-0000-000000000000'::uuid), key);

CREATE TABLE IF NOT EXISTS performance_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  athlete_id uuid NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  metric_key varchar(80) NOT NULL,
  metric_id uuid REFERENCES performance_metric_definitions(id) ON DELETE SET NULL,
  measured_on date NOT NULL,
  context performance_context NOT NULL DEFAULT 'regular',
  value_numeric numeric(10,3) NOT NULL,
  secondary_value numeric(10,3),
  secondary_unit varchar(30),
  unit varchar(30) NOT NULL,
  notes text,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT performance_tests_value_chk CHECK (value_numeric >= 0)
);
CREATE INDEX IF NOT EXISTS performance_tests_athlete_metric_idx ON performance_tests(athlete_id, metric_key, measured_on DESC);

INSERT INTO injury_catalog (code, name, body_part, default_severity, is_active)
SELECT seed.code, seed.name, seed.body_part, seed.default_severity, true
FROM (VALUES
  ('ankle_sprain','Esguince de tobillo','tobillo','moderate'),
  ('hamstring_strain','Distensión isquiotibial','muslo posterior','moderate'),
  ('quad_strain','Distensión de cuádriceps','muslo anterior','moderate'),
  ('contusion','Contusión','general','minor'),
  ('patellar_tendinopathy','Tendinopatía rotuliana','rodilla','moderate'),
  ('pubalgia','Pubalgia','cadera','moderate'),
  ('calf_strain','Lesión de gemelo','pantorrilla','moderate'),
  ('knee_sprain','Esguince de rodilla (LCA/LCL/MCL)','rodilla','severe'),
  ('plantar_fasciitis','Fascitis plantar','pie','minor'),
  ('low_back_pain','Lumbalgia','lumbar','minor'),
  ('concussion','Conmoción','cabeza','severe'),
  ('fracture','Fractura','general','severe'),
  ('overload','Sobrecarga','general','minor')
) AS seed(code,name,body_part,default_severity)
WHERE NOT EXISTS (SELECT 1 FROM injury_catalog ic WHERE ic.club_id IS NULL AND ic.code = seed.code);

INSERT INTO performance_metric_definitions (key,name,unit,direction,category,capture_fields,is_system,is_active)
SELECT seed.key, seed.name, seed.unit, seed.direction::performance_direction, seed.category, seed.capture_fields::jsonb, true, true
FROM (VALUES
  ('sprint_30m','Sprint 30m','s','lower_better','speed','{"value":true}'),
  ('sprint_50m','Sprint 50m','s','lower_better','speed','{"value":true}'),
  ('sprint_100m','Sprint 100m','s','lower_better','speed','{"value":true}'),
  ('run_2km','2 km','s','lower_better','endurance','{"value":true}'),
  ('run_5km','5 km','s','lower_better','endurance','{"value":true}'),
  ('run_10km','10 km','s','lower_better','endurance','{"value":true}'),
  ('jump_cmj','Salto CMJ bilateral','cm','higher_better','jump','{"value":true}'),
  ('jump_left','Salto pie izquierdo','cm','higher_better','jump','{"value":true}'),
  ('jump_right','Salto pie derecho','cm','higher_better','jump','{"value":true}'),
  ('agility','Agilidad/YoYo','s','lower_better','agility','{"value":true}')
) AS seed(key,name,unit,direction,category,capture_fields)
WHERE NOT EXISTS (SELECT 1 FROM performance_metric_definitions pmd WHERE pmd.club_id IS NULL AND pmd.key = seed.key);
