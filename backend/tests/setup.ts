import 'dotenv/config';
import { afterAll, beforeAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { closeDb, db, pool } from '../src/db/client.js';
import { seedGlobalDisciplines } from '../src/db/seed.js';

export let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  await seedGlobalDisciplines(db);
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  await closeDb();
});

export async function resetDb() {
  await pool.query(`TRUNCATE
    audit_logs, season_snapshots, athlete_match_stats, match_events, match_callups, match_staff,
    anthropometrics, medical_documents, treatments, injuries, medical_conditions, medical_profiles,
    finance_transactions, fee_payments, fee_charges, athlete_finance_exceptions, salary_payments, salary_payables, salary_contracts, sponsorship_installments, sponsorships, player_transfers, finance_categories,
    attendance_record_changes, attendance_records, absence_requests, attendance_session_divisions, attendance_sessions, attendance_schedules,
    inventory_movements, inventory_loans, inventory_lots, inventory_items, inventory_categories,
    matches, stage_team_groups, competition_teams, competition_stages, competitions, opponents, seasons,
    roster_entries, athlete_guardians, athletes,
    staff_assignments, staff_members, staff_roles,
    club_modules, venues, divisions, clubs, files,
    tenant_memberships, tenants, oauth_states, refresh_tokens, users
    CASCADE`);
  await seedGlobalDisciplines(db);
}