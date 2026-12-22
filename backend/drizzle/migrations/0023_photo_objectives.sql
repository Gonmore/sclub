ALTER TYPE file_purpose ADD VALUE IF NOT EXISTS 'club_photo';
ALTER TYPE file_purpose ADD VALUE IF NOT EXISTS 'division_photo';
ALTER TYPE file_purpose ADD VALUE IF NOT EXISTS 'athlete_photo_extra';
ALTER TYPE file_purpose ADD VALUE IF NOT EXISTS 'athlete_document';

CREATE TYPE photo_objective_scope AS ENUM ('club','division','athlete');
CREATE TYPE photo_objective_kind AS ENUM ('image','document');

CREATE TABLE photo_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT,
  division_id uuid REFERENCES divisions(id) ON DELETE CASCADE,
  scope photo_objective_scope NOT NULL DEFAULT 'club',
  kind photo_objective_kind NOT NULL DEFAULT 'image',
  code varchar(60) NOT NULL,
  name varchar(120) NOT NULL,
  description text,
  target_count smallint NOT NULL DEFAULT 1,
  sort_order smallint NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX photo_objectives_club_idx ON photo_objectives(club_id, division_id);

CREATE TABLE photo_objective_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT,
  objective_id uuid NOT NULL REFERENCES photo_objectives(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  athlete_id uuid REFERENCES athletes(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX photo_objective_files_obj_idx ON photo_objective_files(objective_id, athlete_id);
CREATE INDEX photo_objective_files_file_idx ON photo_objective_files(file_id);
