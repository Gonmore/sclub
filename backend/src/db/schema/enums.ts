import { pgEnum } from 'drizzle-orm/pg-core';

export const tenantStatusEnum = pgEnum('tenant_status', ['active', 'suspended', 'archived']);
export const tenantRoleEnum = pgEnum('tenant_role', ['owner', 'admin', 'member']);
export const oauthPurposeEnum = pgEnum('oauth_purpose', ['staff_login', 'attendance_checkin', 'absence_request', 'athlete_register']);
export const auditActorTypeEnum = pgEnum('audit_actor_type', ['user', 'athlete', 'system']);
export const filePurposeEnum = pgEnum('file_purpose', ['club_logo', 'opponent_logo', 'athlete_photo', 'staff_photo',
  'absence_attachment', 'medical_document', 'finance_attachment', 'sponsorship_contract', 'other',
  'club_photo', 'division_photo', 'athlete_photo_extra', 'athlete_document']);
export const fileStatusEnum = pgEnum('file_status', ['pending', 'ready', 'deleted']);
export const moduleCodeEnum = pgEnum('module_code', ['attendance', 'finance', 'history']);
export const clubStatusEnum = pgEnum('club_status', ['active', 'archived']);
export const branchEnum = pgEnum('branch', ['male', 'female', 'mixed']);
export const divisionKindEnum = pgEnum('division_kind', ['school', 'youth', 'reserve', 'senior']);
export const sexEnum = pgEnum('sex', ['male', 'female']);
export const dominantSideEnum = pgEnum('dominant_side', ['left', 'right', 'both']);
export const athleteStatusEnum = pgEnum('athlete_status', ['active', 'inactive', 'transferred_out', 'retired']);
export const rosterStatusEnum = pgEnum('roster_status', ['active', 'loaned', 'left']);
export const personStatusEnum = pgEnum('person_status', ['active', 'inactive']);
export const seasonStatusEnum = pgEnum('season_status', ['planned', 'active', 'closed']);
export const competitionFormatEnum = pgEnum('competition_format', ['league', 'knockout', 'league_knockout', 'groups_knockout', 'friendly']);
export const competitionStatusEnum = pgEnum('competition_status', ['planned', 'in_progress', 'finished']);
export const stageTypeEnum = pgEnum('stage_type', ['league', 'group', 'knockout']);
export const matchStatusEnum = pgEnum('match_status', ['scheduled', 'live', 'finished', 'postponed', 'cancelled']);
export const callupStatusEnum = pgEnum('callup_status', ['called', 'withdrawn']);
export const teamSideEnum = pgEnum('team_side', ['own', 'opponent']);
export const snapshotSubjectEnum = pgEnum('snapshot_subject', ['athlete', 'staff']);
export const inventoryKindEnum = pgEnum('inventory_kind', ['asset', 'training_material', 'apparel']);
export const apparelVariantEnum = pgEnum('apparel_variant', ['home', 'away', 'training', 'casual', 'other']);
export const inventoryMovementTypeEnum = pgEnum('inventory_movement_type', ['initial', 'lot_in', 'write_off',
  'loan_out', 'loan_return', 'loan_lost', 'permanent_out', 'adjustment_in', 'adjustment_out', 'maintenance_out', 'maintenance_return']);
export const recipientTypeEnum = pgEnum('recipient_type', ['staff', 'athlete', 'other']);
export const loanStatusEnum = pgEnum('loan_status', ['open', 'partially_returned', 'returned', 'closed_with_loss']);
export const attendanceEventTypeEnum = pgEnum('attendance_event_type', ['training', 'match', 'gym', 'other']);
export const attendanceSessionStatusEnum = pgEnum('attendance_session_status', ['scheduled', 'open', 'closed', 'cancelled']);
export const attendanceStatusEnum = pgEnum('attendance_status', ['present', 'late', 'absent', 'justified']);
export const attendanceSourceEnum = pgEnum('attendance_source', ['qr', 'manual', 'system_close', 'justification']);
export const absenceRequestStatusEnum = pgEnum('absence_request_status', ['pending', 'approved', 'rejected', 'cancelled']);
export const financeDirectionEnum = pgEnum('finance_direction', ['income', 'expense']);
export const financeSourceTypeEnum = pgEnum('finance_source_type', ['manual', 'fee_payment', 'salary_payment',
  'inventory_lot', 'sponsorship', 'transfer']);
export const chargeStatusEnum = pgEnum('charge_status', ['pending', 'partial', 'paid', 'waived', 'cancelled']);
export const paymentMethodEnum = pgEnum('payment_method', ['cash', 'bank_transfer', 'qr', 'card', 'check', 'other']);
export const financeExceptionTypeEnum = pgEnum('finance_exception_type', ['scholarship', 'salary', 'mixed']);
export const payeeTypeEnum = pgEnum('payee_type', ['athlete', 'staff']);
export const contractStatusEnum = pgEnum('contract_status', ['active', 'suspended', 'ended']);
export const recurrenceEnum = pgEnum('recurrence', ['once', 'monthly', 'quarterly', 'yearly']);
export const sponsorshipStatusEnum = pgEnum('sponsorship_status', ['active', 'ended', 'cancelled']);
export const installmentStatusEnum = pgEnum('installment_status', ['pending', 'received', 'cancelled']);
export const transferDirectionEnum = pgEnum('transfer_direction', ['in', 'out']);
export const injuryContextEnum = pgEnum('injury_context', ['match', 'training', 'other']);
export const injurySeverityEnum = pgEnum('injury_severity', ['minor', 'moderate', 'severe']);
export const injuryStatusEnum = pgEnum('injury_status', ['active', 'rehab', 'cleared']);
export const conditionStatusEnum = pgEnum('condition_status', ['active', 'chronic', 'resolved']);
export const medicalDocTypeEnum = pgEnum('medical_doc_type', ['xray', 'mri', 'ultrasound', 'ct', 'lab', 'report', 'other']);
export const competitionTeamStatusEnum = pgEnum('competition_team_status', ['active', 'relegated', 'promoted']);
export const competitionTeamSourceEnum = pgEnum('competition_team_source', ['manual', 'copied', 'promoted']);
export const performanceContextEnum = pgEnum('performance_context', ['preseason', 'regular', 'offseason']);
export const performanceDirectionEnum = pgEnum('performance_direction', ['higher_better', 'lower_better']);

export const photoObjectiveScopeEnum = pgEnum('photo_objective_scope', ['club', 'division', 'athlete']);
export const photoObjectiveKindEnum = pgEnum('photo_objective_kind', ['image', 'document']);


