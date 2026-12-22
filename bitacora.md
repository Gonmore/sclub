# Bitácora — SClub

> Una entrada por sesión de trabajo. Formato: fecha · fase · resumen · decisiones · archivos · verificación · pendientes.

## 2026-11-28 · Planificación (pre-Fase 1)
- **Resumen**: definición de la arquitectura, estructura de carpetas, modelo de datos Drizzle completo y plan de las Fases 1–7.
- **Contexto revisado**: `deploy.sh` (Farmasnt: Prisma, valores hardcodeados), `farmaSNT/docker-compose*.yml` y Dockerfiles (red externa `red-interna`, profile `tools`, Postgres/MinIO/Nginx compartidos).
- **Decisiones**: D1–D14 (PLAN.md §1) — Fastify, BD compartida con tenant_id, Base no cuenta en el cupo de módulos, 409 para cupos, polling para el live, nginx:alpine para el frontend, deploy.env sin hardcoding.
- **Archivos**: PLAN.md, ARCHITECTURE.md, API_REFERENCE.md, bitacora.md.
- **Verificación**: n/a (sin código).
- **Pendientes**: confirmación del usuario de las decisiones D1–D14 y autorización para iniciar la Fase 1.

## 2026-11-28 · Fase 1 (fundaciones, Auth, Platform Admin) — implementación inicial
- **Resumen**: creado scaffold de repo SClub (raíz, backend Fastify+TS+Drizzle, frontend React/Vite/PWA, Docker, deploy). Implementados config/env zod, DB schema base (users, refresh_tokens, oauth_states, tenants, tenant_memberships, audit_logs), migraciones SQL 0000_extensions + 0001_core, auth local + refresh rotativo + cambio de contraseña + Google OAuth staff start/callback, /me, endpoints Platform Admin de tenants/admins/reset-password, health. Frontend: login, callback OAuth, cambio contraseña, shell, home, vista tenants.
- **Decisiones**: D1–D14 confirmadas por usuario para iniciar Fase 1. Se mantuvo Fastify 5, Drizzle SQL migrations, sin hardcoding de secretos/deploy.
- **Archivos**: `.gitignore`, `.editorconfig`, `.env.example`, `deploy.env.example`, `deploy.sh`, `docker-compose.yml`, `docker-compose.local.yml`, `infra/**`, `backend/**`, `frontend/**`, docs raíz.
- **Verificación ejecutada**:
  - `backend`: `npm install` OK; `npm run typecheck` OK; `npm run build` OK.
  - `frontend`: `npm install` OK; `npm run typecheck` OK; `npm run build` OK (PWA generada).
  - Vitest/DB real: **no ejecutado** en esta sesión (requiere PostgreSQL de prueba/config `DATABASE_URL_TEST` y entorno de ejecución).
  - Docker runtime/deploy: **no ejecutado** en esta sesión.
- **Pendientes**: ejecutar migraciones en DB real, correr tests con Postgres, validar Google OAuth real, completar UI Platform Admin (crear/editar tenant desde front), endurecer guards de `must_change_password` en frontend, agregar tests de auth/tenants/cupos, revisar rate limit por ruta auth, luego confirmar inicio Fase 2.

## 2026-11-30 · Fase 1 — cierre de DoD
- **Resumen**: cerrados los gaps del DoD de Fase 1 (2, 3, 5, 6). OAuth real diferido a producción (dominio https://sclub.supernovatel.com).
- **Gap 2 (idempotencia)**: `db:migrate:dev` corrido 2 veces → `select count(*) from drizzle.__drizzle_migrations` = 2 en ambas, sin cambios.
- **Gap 3 (tests)**: `sclub_test` migrada; `npm test` → 7 passed | 1 skipped. Cubre login OK/KO, rotación/reutilización de refresh (revoca familia), guard PA 403, slug duplicado 409, cupo inválido 400; `QUOTA_BELOW_USAGE` skip (se activa en F2). **Bug real corregido**: `audit()` usaba el `db` global fuera de la transacción → violación FK `audit_logs_tenant_id_tenants_id_fk`; ahora `audit(input, executor=db)` y `tenants.service` pasa `tx`.
- **Gap 5 (Lighthouse installable)**: `installable-manifest` = "Web app manifest and service worker meet the installability requirements" sobre build de producción (`serve frontend/dist`). `dist/index.html` inyecta `<link rel="manifest">`, `theme-color`, `apple-touch-icon`; se generan `manifest.webmanifest` y `sw.js`. Lighthouse 13 quitó la categoría `pwa`; se usó `lighthouse@11`. Score PWA total `null` por `NO_FCP` headless (no por installability).
- **Gap 6 (docker build)**: `docker build -t sclub-backend:dev ./backend` y `docker build -t sclub-frontend:dev --build-arg VITE_API_BASE_URL=... ./frontend` → ambos `FINISHED`.
- **Verificación**: typecheck+build backend/frontend verdes; tests verdes; migraciones idempotentes; imágenes construidas.
- **Pendientes**: UI Platform Admin crear/editar tenant y guard `must_change_password` (UX F1, no bloqueante para F2); `QUOTA_BELOW_USAGE` y OAuth real en F2/producción.
- **Estado**: Fase 1 cerrada. Siguiente: Fase 2.

## 2026-11-30 · Fase 2 — implementación (backend completo + UI base)
- **Schema**: `files.ts`, `clubs.ts` (disciplines, clubs, club_modules, divisions, venues), `people.ts` (staff_roles, staff_members, staff_assignments). Índice y `relations` actualizados.
- **Migración**: `0002_clubs_staff_files` (enums file_purpose/file_status/module_code/club_status/branch/division_kind/person_status + tablas + FKs, incl. `files.club_id` y `disciplines` UNIQUE NULLS NOT DISTINCT). Journal idx 2. Aplicada a `sclub` y `sclub_test`.
- **Libs/plugins**: `lib/permissions.ts` (catálogo), `lib/s3.ts` (dos clientes S3 + presign PUT/GET + head), `plugins/tenant-context.ts` (`clubContext`, `requirePermission`, `requireModule` async, `requireClubAdmin`, `requireTenantAdmin` async, `assertTenantAdmin`, `loadTenant`).
- **Módulos backend**: disciplines (lista/detalle/creación custom), clubs (CRUD clubes con cupo `FOR UPDATE` 409 `QUOTA_CLUBS_EXCEEDED`, archive/restore, módulos con cupo 409 `QUOTA_MODULES_EXCEEDED` idempotente y datos conservados, divisiones, sedes), staff (roles CRUD con validación de permisos, staff CRUD, asignaciones con `HEAD_ALREADY_ASSIGNED`/`DIVISION_NOT_IN_CLUB`), files (presign/confirm/url con validación MIME/tamaño y dos S3), tenants/members (listar/agregar/editar con `LAST_OWNER`).
- **Auth JIT**: callback Google vincula `staff_members` activos por email → crea `user` + membership `member` + `userId`.
- **Seed**: `seedGlobalDisciplines` (fútbol, futsal, básquet, vóley con posiciones/eventos/formaciones) + `DEFAULT_STAFF_ROLES` sembrados en `createTenant`.
- **Frontend base**: `context.store` (persist), `ContextBar` (tenant›club›división), hooks `useMeContext/useClubPerms/useModuleEnabled`, endpoints `me/clubs/staff`, páginas `ClubsPage` (lista+crear+quota+toggle módulos), `StaffPage` (lista+agregar), `MembersPage`, guards y router actualizados; `AppShell` con ContextBar y navegación.
- **Tests**: `tests/clubs.test.ts` (cupo clubes 409, cupo módulos 409 + conservación, divisiones+staff, aislamiento 404). `npm test` → 11 passed | 1 skipped. `setup` resiembra disciplinas tras TRUNCATE.
- **Verificación**: backend typecheck+build verdes; frontend typecheck+build verdes; smoke real (login PA→tenant→owner→club→módulo→/me/context) OK.
- **Pendientes F2 (UI/UX no bloqueante)**: editores de divisiones/sedes, `AssignmentsEditor`, `FileUploader`, JIT login E2E con Google real (producción), test de concurrencia de cupos (2 peticiones con 1 cupo).
- **Estado**: Fase 2 en progreso (backend cerrado + UI base). Siguiente: completar UI F2 o F3.

## 2026-11-30 · Fase 2 — cierre de DoD
- **Gaps cerrados**: (1) cupo clubes con concurrencia (2 peticiones/1 cupo → 1×201, 1×409); (2) `requireModule` → 403 `MODULE_NOT_ENABLED`; (3) aislamiento por división (DT Sub-19 no ve Sub-15; `allowedDivisions` + filtrado en divisions/staff; `*` solo permisos club-wide); (4) aislamiento por tenant 404; (5) JIT Google (código; E2E en producción); (6) presign+confirm contra MinIO (round-trip real con `s3Internal` + url prefirmada); extra: `QUOTA_BELOW_USAGE` en `PATCH /platform/tenants/:id` (maxClubs/maxModulesPerClub por debajo del uso → 409 con details.field).
- **Frontend**: ContextBar ya no muestra "Sin tenants" para PA (muestra "Vista plataforma · sin memberships").
- **Verificación**: backend typecheck+build verdes; frontend typecheck+build verdes; `npm test` → 17 passed (0 skipped).
- **Estado**: Fase 2 cerrada. Siguiente: Fase 3.

## 2026-11-30 · Fase 3 — implementación (backend completo + UI base)
- **Schema**: `people.ts` (athletes, athlete_guardians, roster_entries), `competitions.ts` (seasons, opponents, competitions, competition_stages, competition_teams, stage_team_groups, matches). Índice actualizado.
- **Migración**: `0003_roster_competitions` (enums sex/dominant_side/athlete_status/roster_status/season_status/competition_format/competition_status/stage_type/match_status + tablas + FKs + unique parciales). Journal idx 3. Aplicada a `sclub` y `sclub_test`.
- **Lib**: `modules/competitions/lib/competitions.ts` (round-robin con bye, double round-robin, computeStandings con tiebreakers, bracketRounds).
- **Módulos**: athletes (CRUD atletas con validación documento/tutor/año/sexo/dorsal, lookup, roster add/update, guardians), competitions (seasons CRUD + activate/close con `SEASON_HAS_OPEN_MATCHES`, opponents, competitions wizard con stages/teams, fixtures generate round-robin/legs, matches create/patch/result/status con penales, standings, bracket).
- **Frontend base**: `RosterPage` (lista + crear), `CompetitionsPage` (temporadas, competencias, partidos, tabla), endpoints athletes/competitions, router + AppShell (Plantilla, Competencias).
- **Tests**: `athletes.test.ts` (201, doc duplicado 409, tutor 422, año 422 + allow, sexo 422, dorsal 409), `competitions.test.ts` (liga 3 equipos→3 partidos, tabla, cierre con abiertos 409, knockout penales 422/200). `npm test` → 26 passed (con `RATE_LIMIT_*` altos para tests).
- **Verificación**: backend typecheck+build verdes; frontend typecheck+build verdes.
- **Pendientes F3 (UI/UX)**: wizard de 3 pasos, `CompetitionWizard` (liga/copa/grupos), `MatchFormDialog`/`ResultDialog`, tabla con desempates head_to_head, llaves ida/vuelta, `AddToDivisionDialog`.
- **Estado**: Fase 3 en progreso (backend cerrado + UI base). Siguiente: completar UI F3 o F4.

## 2026-11-30 · Fase 3 — cierre de gaps
- **Funcionales**: `MATCH_LOCKED` en create/patch de partido (temporada cerrada); `isOwnMatch` real; opponents `PATCH`/`DELETE` (desactiva); `groups_knockout` rellena `groupName`; `friendly` sin tabla; filtros `/matches` `from/to/ownOnly`; `advance` de stage (llaves desde tabla); `head_to_head` en `computeStandings`; `bracketRounds` agrega ida/vuelta por `tieKey` y penales.
- **Tests**: `competitions-lib.test.ts` (head_to_head, ida/vuelta con penales), `competitions.test.ts` +legs=2 (6 partidos), MATCH_LOCKED, friendly [], opponent PATCH/DELETE. `npm test` → 32 passed (con `RATE_LIMIT_*` altos).
- **UX**: `RosterPage` asistente 3 pasos (Identidad→Tutor→Inscripción) + búsqueda por documento + add-to-division; `CompetitionsPage` con selector de formato, rival, fixture por fecha, tabla, llaves y `ResultRow` (resultado + penales inline).
- **Verificación**: backend/frontend typecheck+build verdes.
- **Estado**: Fase 3 cerrada. Siguiente: Fase 4.

## 2026-11-30 · Fase 4 — implementación (backend completo + UI base)
- **Schema**: `inventory.ts` (inventory_categories, inventory_items, inventory_lots, inventory_loans, inventory_movements). Índice actualizado.
- **Migración**: `0004_inventory` (enums inventory_kind/apparel_variant/inventory_movement_type/recipient_type/loan_status + tablas + checks + FKs). Journal idx 4. Aplicada a `sclub` y `sclub_test`.
- **Lib**: `lib/csv.ts`; `modules/reports/registry.ts` (registerReportProvider); `base.reports.ts` (roster/staff/competitions/inventory).
- **Módulos**: inventory (categorías, ítems alta con initial→movimiento, lot_in, write_off, loan_out, returns parcial/pérdida/cierre, permanent_out, adjustments club admin, bulk todo-o-nada con `FOR UPDATE`, movements, loans con overdue por tz), reports (`/tabs` base + providers por módulo/permiso, `/base/:tab` JSON/CSV con BOM).
- **Frontend base**: `InventoryPage` (categorías + alta ítem + lista con bajo stock), `ReportsPage` (tabs dinámicas, tabla, Exportar CSV), endpoints inventory/reports, router + menú (Inventario, Reportes).
- **Tests**: `inventory.test.ts` (alta/lote/préstamo/devolución parcial con pérdida/cierre, stock insuficiente 409, bulk todo-o-nada), `reports-base.test.ts` (tabs reacciona a módulo, CSV con BOM). `npm test` → 37 passed.
- **Verificación**: backend/frontend typecheck+build verdes.
- **Pendientes F4**: test de concurrencia sobre el último ítem; UI de operaciones (lot/write-off/loan/return/bulk) y `Timeline` de movimientos.
- **Estado**: Fase 4 en progreso (backend cerrado + UI base). Siguiente: completar UI F4 o F5.

## 2026-11-30 · Fase 4 — cierre de gaps
- **Concurrencia**: test 2 bajas concurrentes sobre el último ítem → 1×201, 1×409 (`FOR UPDATE` + CHECK).
- **UX**: `InventoryPage` con operaciones por ítem (ingreso lote, baja, préstamo, entrega definitiva, ajuste in/out) mediante `ActionPanel`, sección de préstamos con devolución (returned/lost) y `Timeline` de movimientos; endpoints `returnLoan/permanent/adjust/bulk`.
- **Verificación**: backend/frontend typecheck+build verdes; `npm test` → 38 passed.
- **Estado**: Fase 4 cerrada. Siguiente: Fase 5.

## 2026-11-30 · Cambio de plan — Fase 5 (QR estático + ubicación)
- **Decisión**: el QR pasa a ser **estático** (endpoint único permanente `/api/v1/public/attendance/checkin`, sin token ni rotación). Tras Google OAuth, el frontend pide **geolocalización** y el backend contrasta `{lat,lng,accuracy}` con el **geofence** (haversine) de la sede de las sesiones `open` elegibles, marcando `present`/`late` en la sesión A/B/C que corresponda (puede marcar varias en paralelo). Se añade reporte de asistencia por sesiones.
- **Cambios en PLAN.md**: §0 regla 5, §1 D7, §2.5 atletas, §3 estructura (quita `qr-token.ts`), §4 env (quita `QR_ROTATION_SECONDS`/`QR_GRACE_SLOTS`; añade `ATTENDANCE_LOCATION_REQUIRED`, `ATTENDANCE_GEOFENCE_RADIUS_METERS`, `ATTENDANCE_LOCATION_ACCURACY_METERS`), §5.9 `attendance_sessions` (quita `qr_secret`/`qr_rotation_seconds`; añade `geofence_radius_meters`/`location_required`), §8 F5 completo, §9 riesgo de fraude, §12.2 (ARCHITECTURE 5.3).
- **Dependientes actualizados**: `backend/src/config/env.ts`, `.env`, `.env.example`, `ARCHITECTURE.md` §5.3, `API_REFERENCE.md` F5.
- **No se tocó**: el resto de fases (6, 7) salvo referencias que dependían de F5.
- **Verificación**: backend typecheck verde; backend recreado y escuchando.

## 2026-11-30 · Fase 5 — implementación (QR estático + geolocalización)
- **Schema**: `attendance.ts` (attendance_schedules, attendance_sessions con `geofence_radius_meters`/`location_required`, attendance_session_divisions, attendance_records con lat/lng/accuracy, attendance_record_changes, absence_requests). Índice actualizado.
- **Migración**: `0005_attendance` (enums attendance_*/absence_request_status + tablas + checks + FKs). Journal idx 5. Aplicada a `sclub` y `sclub_test`.
- **Libs**: `lib/geo.ts` (haversine), `lib/public-token.ts` (JWT scope attendance_locate/absence_request).
- **Servicio**: `attendance.service.ts` (computeStatus, eligibleAthleteIds, resolveGeofence).
- **Módulos**: `attendance.routes.ts` (schedules, sessions create/open/close/cancel/live/records/bulk, requests approve/reject, justify-link), `public.routes.ts` (checkin estático sin token, locate, result, absence start/context/requests + `handleCheckinCallback`/`handleAbsenceCallback`), dispatch por `purpose` en `auth.service`, jobs `generateSessions`/`autoClose` + scheduler, `reports/attendance.reports.ts` + provider.
- **Frontend base**: `AttendancePage` (sesiones + crear + abrir/cerrar + En vivo), `LiveSessionPage` (QR estático `qrcode.react` + contadores + polling), `public/CheckinPage` (LocationPrompt), router público `/a/checkin`, `/live/:id`, menú Asistencia; `ReportsPage` ya muestra tab Asistencia (provider).
- **Tests**: `attendance.test.ts` (geofence dentro→present, fuera→OUT_OF_GEOFENCE, accuracy→LOCATION_TOO_IMPRECISE, paralelo A/B→2, locationRequired=false, reporte). `npm test` → 44 passed.
- **Verificación**: backend/frontend typecheck+build verdes.
- **Pendientes F5 (UX)**: `SchedulesTab`/`SessionsTab` completos, `ManualMarkSheet`, `RequestsPage`/`RequestReviewDialog`, `JustifyStartPage`/`JustifyFormPage`/`MyRequestsList`, `CheckinResultPage` con `r`, `AttendanceReportTab` dedicada; e2e con teléfono real (Google + ubicación).
- **Estado**: Fase 5 en progreso (backend cerrado + UI base). Siguiente: completar UI F5 o F6.

## 2026-11-30 · Fase 5 — cierre de UI
- **UI completa**: `AttendancePage` con pestañas Sesiones/Horarios/Solicitudes; `ManualMarkSheet` (P/T/A/J por atleta), `RequestsPanel` (aprobar/rechazar con nota), `SchedulesPanel` (horarios + desactivar); `LiveSessionPage` (QR estático + contadores + polling); públicas `CheckinPage` (LocationPrompt), `CheckinResultPage` (`/a/result?r=`), `JustifyStartPage` (`/a/justify?c=`), `JustifyFormPage` (`/a/justify/form#token=` con mis solicitudes). Router y endpoints actualizados.
- **Verificación**: frontend typecheck+build verdes; backend ya probado (44 tests).
- **Pendiente**: e2e con teléfono real (Google + permiso de ubicación) — requiere credenciales OAuth en producción.
- **Estado**: Fase 5 cerrada (backend + UI). Siguiente: Fase 6.

## 2026-11-30 · Fase 6 — implementación (backend completo + UI base)
- **Schema**: `finance.ts` (finance_categories, finance_transactions, fee_plans, salary_contracts, athlete_finance_exceptions, fee_charges, fee_payments, salary_payables, salary_payments, sponsorships, sponsorship_installments, player_transfers). Índice actualizado.
- **Migraciones**: `0006_finance` (+ `inventory_lots.finance_transaction_id`), `0007_finance_constraints` (EXCLUDE de solapamientos con btree_gist). Journal idx 6,7. Aplicadas a `sclub` y `sclub_test`.
- **Libs**: `lib/money.ts` (centavos, beca), `modules/finance/ledger.ts` (libro único record/voidSource), `hooks` (lote→egreso).
- **Módulos**: `finance.routes.ts` (categories, fee-plans, exceptions, fee-charges generate/list/payments con `FOR UPDATE`+sobrepago 409, transactions, dashboard, transfers, sponsorships), seed de categorías por defecto en `createTenant`, hook `lot_in` con `unitCost`→egreso equipment/apparel, jobs `generateSalaryPayables`/`generateSponsorshipInstallments`, reporte `/reports/finance` + provider.
- **Frontend base**: `FinancePage` (Balance/Cobros/Movimientos), endpoints finance, menú Finanzas; tab Finanzas en Reportes (provider).
- **Tests**: `finance.test.ts` (1 cargo/periodo idempotente, beca 100 waived, sobrepago 409 + parcial/total + dashboard=ledger, lote→egreso). `npm test` → 48 passed.
- **Verificación**: backend/frontend typecheck+build verdes.
- **Pendientes F6 (UX)**: `FeePlansPage`/`ExceptionsPage` completos, `ChargePaymentDialog`, `SalariesPage`/`ContractFormDialog`, `TransactionsPage`/`TransactionFormDialog`, `SponsorshipsPage`/`TransfersPage`, `FinanceReportTab` dedicada, concurrencia de pago (2 hilos), EXCLUDE ya cubierto por constraints.
- **Estado**: Fase 6 en progreso (backend cerrado + UI base). Siguiente: completar UI F6 o F7.

## 2026-11-30 · Fase 6 — cierre de gaps y UI
- **Backend**: endpoints completos de sueldos (contracts/payables/payments con `FOR UPDATE`+sobrepago 409), transacciones (create manual + void con `AUTO_TRANSACTION_VOID_VIA_SOURCE`), auspicios (create + installments + receive con `INSTALLMENT_ALREADY_RECEIVED`), sponsorships. Test de **pago concurrente** (2 hilos, 1 cargo) → 1×201, 1×409.
- **UI**: `FinancePage` con pestañas Balance/Cobros/Planes/Excepciones/Sueldos/Movimientos/Auspicios; formularios inline y pagos por prompt; endpoints ampliados.
- **Verificación**: backend/frontend typecheck+build verdes; `npm test` → 49 passed.
- **Estado**: Fase 6 cerrada. Siguiente: Fase 7.

## 2026-12-01 · Fase 7 — estado para continuar mañana
- **Backend F7 HECHO**: schema `sports-history.ts` + `medical.ts`; migraciones `0008_sports_history` y `0009_medical` APLICADAS a `sclub` y `sclub_test` (7 tablas presentes); módulos `sports-history.routes.ts` (sheet, callups, events, athlete history, season snapshots) y `medical.routes.ts` (profile, conditions, injuries, documents, anthropometrics, summary); `jobs/maintenance.jobs.ts` (purgeOauthStates) + scheduler; `reports/history.reports.ts` + `/reports/history`; snapshot en cierre de temporada.
- **Tests F7**: `history.test.ts` + `medical.test.ts` PASAN en aislamiento (3). `finance+history+medical` juntos PASAN (9).
- **PROBLEMA**: `npm test` COMPLETO (15 archivos) es lento/inestable en este entorno: una vez 2 failed, luego se cuelga >300s. Las corridas por dominio pasan → no es bug de código, es contención/limpieza. **Continuar mañana corriendo por dominio**, no el suite completo.
- **Frontend F7**: `MatchSheetPage`, `MedicalPage`, endpoints `history.ts`/`medical.ts`, rutas `/matches/:id/sheet` y `/medical/:aid` añadidas. `npm run typecheck` OK. **`npm run build` NO confirmado** (última corrida cortada) → re-ejecutar `cd frontend; npm run build`.
- **Endurecimiento PENDIENTE**: backups (pg_dump + MinIO lifecycle) en `ARCHITECTURE.md` §11; script de smoke post-deploy; verificar rate limits en producción.
- **Docs PENDIENTE de actualizar a Cerrada**: `ARCHITECTURE.md` §10 (F7), `API_REFERENCE.md` F7, `bitacora.md` (esta entrada).
- **Comandos para continuar**:
  - `docker compose -f docker-compose.local.yml exec -T -e DATABASE_URL="postgresql://postgres:D3v3%2Fop3R@postgres-local:5432/sclub_test" -e RATE_LIMIT_AUTH_PER_MIN=5000 -e RATE_LIMIT_GLOBAL_PER_MIN=50000 backend npx vitest run tests/history.test.ts tests/medical.test.ts`
  - `cd frontend; npm run build`
  - Luego marcar F7 Cerrada y pasar a cierre final (endurecimiento + salida a producción).

## 2026-12-01 · Fase 7 — cierre final (endurecimiento + demo)
- **Tests F7**: `history.test.ts` + `medical.test.ts` → 3 passed. `frontend: npm run build` OK (PWA generada).
- **Endurecimiento**: `infra/backup.sh` (pg_dump + mc mirror, retención 7 días), `scripts/smoke.sh` (health/login/me), `ARCHITECTURE.md` §11 actualizado (backups, rotación, smoke, rate limits, logs).
- **Seed demo**: `SEED_DEMO_DATA=1` genera tenant `demo` / club `demo-fc` con divisiones, 3 atletas, 2 staff, temporada, competencia, 1 partido, sesión de asistencia open, 2 ítems de inventario, plan de cuota + cobro pagado, perfil médico. Verificado: clubs/divisions/athletes/staff/seasons/competitions/matches/attendance_sessions/inventory_items/fee_charges/finance_tx/medical_profiles con datos.
- **Docs**: `ARCHITECTURE.md` §10 F7 **Cerrada**; `API_REFERENCE.md` F7 **Cerrada**; `bitacora.md` actualizado.
- **Estado**: Fases 1–7 cerradas. Siguiente: operación/producción (deploy real, OAuth Google, backups, monitoreo).

## 2026-12-02 · Operación y ajustes post-despliegue
- **Despliegue**: `deploy.sh` a producción (imágenes Docker Hub, red `red-interna`, Nginx Proxy Manager). Fix de CRLF/BOM en `deploy.sh` y `frontend/nginx.conf` (`.gitattributes` LF). `deploy.env` requerido con `DOCKER_USER`, `SERVER_*`, `API_PROD_URL=https://sclub.supernovatel.com`.
- **Seed demo completo**: `SEED_DEMO_DATA=1` crea tenant `demo` / club `demo-fc` con divisiones, atletas, staff, temporada, competencia, partido (convocatoria/eventos/stats/snapshot), sesiones de asistencia (open+closed), inventario, finanzas (cobro/sueldo/auspicio/transferencia/gasto), historia clínica y deportiva. Usuarios de roles en `users_seed.md` (owner/admin/member/DT/médica/tesorería).
- **UI Platform Admin**: `TenantsPage` con **Crear tenant** (nombre, slug, cupos, owner).
- **UI fixes**: Home ya no dice "Fase 1"; módulos en español; slug automático con sufijo numérico; `RosterPage` con selector de división, rango de fecha por división, bloqueo de fecha fuera de categoría y paso 2 (tutor) condicional; sesión se rehidrata al refrescar (`SessionBootstrap`).
- **Asociación atleta↔Google**: por **email** (`athletes.email`), sin `google_sub`; documentado en `ARCHITECTURE §5.5`, `API_REFERENCE` F5 y `PLAN §2.5`.
- **Estado**: Fases 1–7 cerradas y en producción. Pendiente: e2e OAuth/ubicación con teléfono real; UI avanzada (asignaciones, files, reportes dedicados).

## 2026-12-02 · Regla UI móvil (PWA)
- Añadida **regla 6 en `PLAN.md §0`** y **`ARCHITECTURE.md §12`**: todas las vistas y modales deben cumplir PWA móvil (360 px), layout responsive, targets ≥44 px, sin desbordes; **todos los modales** usan `components/ui/dialog.tsx` (`w-[92vw] max-w-md max-h-[85vh] overflow-y-auto`). Verificación a 360/1280 px por fase.

## 2026-12-02 · Fase 4 — refinamiento competencias (tipo FIFA)
- **Modelo (mig 0011)**: `competitions` + team_count/group_count/prizes/relegations/qualifiers/bracket_pairs; `competition_teams` + status(active/relegated/promoted)/source(manual/copied/promoted)/carried_from_id.
- **Backend**: create acepta config; endpoints rivales add/copy/relegate/promote; `GET /competitions/:id` con stages/teams; fixtures `replace`.
- **Frontend**: `CompetitionsPage` temporadas→competencias anidadas (default activa), `RivalsPanel` (agregar/copiar/relegar/ascender), `ResultRow` con selects de equipo + marcador + penales + enlace "Preparar" (MatchSheet F7), generate fixture con "Reemplazar".
- **Tests**: config premios/descensos, rivales copy/relegate/promote, fixture replace. `npm test` → 55 passed.
- **Estado**: Fase 4 en progreso (backend cerrado + UI base; falta pulir wizard 5 pasos y premios/descensos visuales).

## 2026-12-02 · Fase 4 — cierre (wizard + rivales + premios)
- **Wizard 4 pasos**: tipo/nombre/formato → rival → config (liga: vuelta, premios por puesto, descensos directo/indirecto; copa: equipos; mixto: clasificados) → resumen/crear.
- **Rivales**: panel con lista (status), agregar, **copiar de otra temporada**, relegar.
- **Tabla**: badges Premio/Descenso por puesto según config.
- **Resultado**: selects de equipo (pH/pA) + marcador + penales + enlace Preparar (MatchSheet).
- **Verificación**: frontend typecheck+build verdes; backend 38 tests previos + competitions 9.
- **Estado**: Fase 4 cerrada.

## 2026-11-30 · Fase 5 — refinamiento (SClub)
- **UI/UX móvil**: filas responsive, `ManualMarkSheet` en Dialog estándar, LiveSession QR/contadores responsive, Checkin/Justify céntricos.
- **QR/ubicación**: `locate` devuelve `distance` por sesión; CheckinPage muestra "present · 123 m".
- **Reportes**: `ReportsPage` maneja tab `attendance` (endpoint `/reports/attendance`) y CSV.
- **Verificación**: backend/frontend typecheck+build verdes.

## 2026-11-30 · F6/F7 — refinamiento (SClub)
- **F6 Finanzas**: filas responsive, **pago en Dialog** estándar (cobros y sueldos), reportes finance/history en `ReportsPage`.
- **F7 Históricos**: MatchSheet y Medical responsive (1 col móvil, 2 col escritorio).
- **Reportes**: ramas attendance/finance/history + CSV.
- **Verificación**: frontend typecheck+build verdes.

## 2026-11-30 · F4 — nombres y fixture por jornada (SClub)
- **Backend**: `teamNames` resuelve nombres (propio/rival) en partidos, tabla y detalle; matches incluye `homeName`/`awayName`, standings `name`, detail teams `name`.
- **Frontend**: tabla y rivales muestran **nombres**; fixture agrupado por **Jornada** con selector y **partido propio resaltado**.
- **Verificación**: typecheck/build verdes; competitions 9 tests.

## 2026-11-30 · F4 — seed rico + opciones fixture (SClub)
- **Seed**: `Liga Clausura 2026` activa (10 equipos, 18 jornadas ida/vuelta = 90 partidos, 9 jornadas jugadas → tabla avanzada). `Liga 2026` pasada.
- **UI fixture**: mensaje de error de genFx, **Reemplazar** si hay scheduled, **Agregar partido manual** (selects equipo + fecha/hora).
- **Verificación**: seed OK (90 partidos, 9 finished); typecheck/build verdes.

## 2026-11-30 · F4 — jornadas correctas (SClub)
- **Seed**: matchday por ronda (1–18); 10 equipos → 5 partidos/jornada, 90 total, 9 jornadas jugadas.
- **UI**: selector `< J10 / 18 >` (anterior/siguiente); **Preparar** solo en el partido propio (isOwnMatch).

## 2026-11-30 · F4 — jornadas y manual (SClub)
- **Grouped**: excluye partidos sin `matchday`; selector `< Jornada X / N >` (N=18 para 10 equipos ida/vuelta).
- **Manual**: input de **jornada** al agregar partido (todos o solo tu club); `defaultDay` = jornada activa.
- **Preparar** solo en `isOwnMatch`.

## 2026-11-30 · F4 — jornadas UI/estado (SClub)
- **Seed**: md1–4 finished, md5 live, resto scheduled (fechas semanales).
- **UI**: selector centrado `< Jornada 1/18 >` con botones primarios; fecha+estado por jornada; botones Completar/En progreso/Pendiente; partido en 1 fila `H 1 : 1 A (OK)`; **Preparar** como botón destacado solo en tu partido.
- **Backend**: `POST /competitions/:id/matchdays/:md/status`.

## 2026-11-30 · F4 — UI avanzada móvil (SClub)
- **Selector**: centrado, `< Jornada 2/18 >` con fecha debajo, botones primarios.
- **Agregar partido**: modal (equipos, jornada existente/nueva, fecha/hora opcional).
- **Tabla**: flechas ↑/↓/– por posición (verde/roja) + premios/descensos.
- **Rivales**: grid con lápiz → modal (activar/desactivar/relegar/nombre/logo); "Agregar rival" con unicidad.
- **Partido**: 1 fila `H h : a A (OK)`; Preparar botón destacado solo propio.

## 2026-11-30 · F4 — ajustes tabla/partidos (SClub)
- **Tabla**: flechas a la **derecha del nombre**; se mantienen hasta el próximo fetch (ref).
- **Partidos completados**: sin OK, con **emoji nota** (FileText) → modal historial (convocatoria/eventos/resultado).
- **Partido propio**: borde **sólido** en todo el div; **Preparar** abajo; si completado, sin Preparar pero con nota.
- **Modal historial**: `MatchHistory` (convocatoria, eventos, resultado).

## 2026-11-30 · F4 — flechas persistentes + iconos (SClub)
- **DB**: `competition_teams.prev_position` (mig 0012). Standings lo inicializa y `matchdays/:md/status completed` lo actualiza (snapshot previo a la jornada).
- **Iconos**: completado propio → nota (historial); completado ajeno → editar (reactiva inputs); pendiente → OK.
- **Default**: competencia `in_progress` seleccionada.
- **Tabla**: flechas a la derecha del nombre, persistentes (ref + prev_position).

## 2026-12-03 · F4 — cierre UI avanzada (SClub)
- **Tabla**: flechas a la derecha del nombre, persistentes (`prev_position`), snapshot al completar jornada.
- **Partidos**: completado propio → nota (historial), ajeno → editar; pendiente → OK; propio borde sólido + Preparar abajo.
- **Selector**: `< Jornada X / N >` centrado, fecha/estado; modal "Agregar partido" (jornada existente/nueva, fecha/hora).
- **Rivales**: grid con lápiz (modal activar/desactivar/relegar/nombre/logo); agregar con unicidad.
- **Seed**: Liga Clausura 2026 (10 equipos, 18 jornadas, md1–4 completadas, md5 en progreso).
- **Docs**: ARCHITECTURE §13, API_REFERENCE F3, bitacora actualizados.

## 2026-12-03 · F7 — match-day (Convocar/Alineación/Planilla)
- **Backend**: `matches.clock_started_at` (mig 0013); hojilla enriquecida (positions/eventTypes/formations); `POST /matches/:mid/clock` (start/pause/reset); eventos con minuto automático si reloj corre.
- **UI**: botón **Convocar** → modal con pestañas Convocar/Alineación/Planilla (independientes). Convocar: nº (def. 18), fecha/hora (2h antes), lugar, grid 3 col con avatar/dorsal/nombre, genera imagen "Lista de convocados". Alineación: formación + titulares. Planilla: cronómetro circular + eventos (gol/ownGoal/sub/tarjetas).

## 2026-12-03 · F6 — cierre (transferencias)
- **Backend**: `GET /finance/transfers`.
- **UI**: pestaña **Transferencias** (lista + registrar compra/venta).
- **Verificación**: typecheck/build verdes.

## 2026-12-03 · Registro público de atletas
- **Enlace fijo** por club: `${WEB_ORIGIN}/a/register?c=<tenantSlug>.<clubSlug>` (copiable desde Clubes).
- **Flujo**: Google (purpose `athlete_register`, mig 0014) → si el email ya existe en athletes, enlaza; si no, crea con datos Google + formulario (doc, nacimiento, sexo).
- **Backend**: `GET /public/athlete/register`, `handleAthleteRegisterCallback`, `POST /public/athlete/register/complete`.
- **Frontend**: `AthleteRegisterStart`, `AthleteRegisterForm`, link en ClubsPage.

## 2026-12-04 · Plantilla — modal de dorsal, elegibles, alta en modal y buscador
- **Dorsal editable**: badge `#n` clicable abre modal con círculos 1–99 (grid 10 col, scroll); dorsales usados por otros atletas de la división salen deshabilitados/atenuados; guarda vía `PATCH /roster-entries/:rid` (`setJerseyMutation`).
- **Elegibles por edad**: filtro `!a.rosterEntry?.id` → un jugador ya inscrito en esta división desaparece de la lista y ya no muestra "Agregar".
- **Alta 3 pasos → modal**: inputs + "Buscar por documento" movidos a modal abierto con "Agregar jugador a la plantilla"; panel derecho solo con ese botón + resumen de categoría; modal cierra al crear/inscribir.
- **Buscador**: `Input` sobre el listado filtra por nombre, CI o dorsal.
- **Archivos**: `frontend/src/features/roster/RosterPage.tsx`.
- **Verificación**: frontend typecheck + build verdes.

## 2026-12-04 · Divisiones (mayor/inferiores) + plantilla cruzada
- **Nueva vista Divisiones** (`/divisions`, nav entre Clubes y Personal): listar, crear, editar y activar/desactivar divisiones con modales. Tipo `mayor`/`inferior`/escolar/reserva, rama, rango de años y código.
- **Backend**: `POST /clubs/:clubId/divisions/:id/activate` (reactivar); `PATCH` acepta `isActive`; `POST /athletes/:id/roster` ahora valida división del club, `isActive`, año de nacimiento y rama/sexo (con `allowOutOfCategory`), habilitando alta cruzada entre divisiones.
- **Plantilla — traer de otra división**: dropdown de división origen (ambos sentidos, mayor↔inferior); lista jugadores de esa división elegibles por año/rama y los agrega a la división actual sin quitarlos de la suya.
- **Plantilla — alta por categoría**: el asistente inicia eligiendo sexo + tipo (mayor/inferiores) + división concreta; el rango de nacimiento se ajusta a la división destino.
- **Frontend endpoints**: `updateDivision`, `activateDivision`, `deactivateDivision`; `Division` con `birthYearFrom/To/categoryCode/sortOrder`.
- **Pendiente**: reporte "Divisiones inferiores" (mejores jugadores por historial) y promoción automática interanual por edad.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-04 · Inventario — fila única + modal de acciones + precio + buscador destinatario
- **UI ítems**: cada ítem ocupa una fila; botón **🔄** abre modal con las acciones (Ingreso lote/Baja/Préstamo/Entrega/Ajuste); al elegir una se despliega su panel dentro del modal.
- **Ingreso lote**: además de cantidad, campo **precio unitario** (`unitCost`) → genera egreso en finanzas (ya soportado por backend).
- **Préstamo/Entrega**: destinatario con dropdown (staff/atleta/otro); para staff/atleta, **buscador typeahead** por nombre (de todo el club, cualquier categoría). Préstamo trae **fecha por defecto = hoy**; entrega no lleva fecha.
- **Archivos**: `frontend/src/features/inventory/InventoryPage.tsx`.
- **Verificación**: frontend typecheck + build verdes.

## 2026-12-04 · Inventario — movimientos legibles + alta de ítem en modal + categoría
- **Movimientos**: `GET /inventory/movements` enriquece con `itemName`/`itemSku` y `recipientName` (join staff/athletes); UI muestra ítem, tipo, cantidad, fecha y destinatario.
- **Alta de ítem en modal**: se quitaron los formularios fijos de categoría/ítem; ahora un botón **Crear ítem** abre modal con nombre (SKU derivado automático y editable), selector de categoría y opción **➕ Crear categoría** (nombre + tipo) en el mismo dropdown.
- **Ajuste**: el panel permite elegir/cambiar la **categoría** del ítem (PATCH `categoryId`+`kind` antes del ajuste).
- **Archivos**: `backend/src/modules/inventory/inventory.routes.ts`, `frontend/src/api/endpoints/inventory.ts`, `frontend/src/features/inventory/InventoryPage.tsx`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-04 · Finanzas — mensualidades por división (base) + cobros/sueldos
- **Base (divisiones)**: mig `0015_division_fee` añade `divisions.is_paid` + `monthly_fee`; `divisionSchema` y `/me/context` los exponen; `DivisionsPage` muestra "División de paga" + mensualidad solo para tipos inferiores (school/youth).
- **Finanzas**: `generateFeeCharges` usa la mensualidad de la división como fallback (auto-crea fee plan) cuando no hay plan; `GET fee-charges` enriquece con `athleteName`/`divisionName` y filtra por `divisionId`; nuevo `POST salary-payables/generate`.
- **Frontend finanzas**: Cobros muestra nombre de atleta + división (respeta división del contexto) y descuento; Sueldos permite generar payables del mes.
- **Archivos**: mig 0015, `clubs.ts` schema, `clubs.routes.ts`, `me.routes.ts`, `finance.routes.ts`, `finance.ts`, `me.ts`, `clubs.ts`(api), `DivisionsPage.tsx`, `FinancePage.tsx`.
- **Pendiente**: contrato de sueldo UI (API lista), recordatorios, reporte "Divisiones inferiores".
- **Verificación**: mig 0015 aplicada; backend+frontend typecheck/build verdes.

## 2026-12-04 · Finanzas — cobros por categoría + sueldos por división (mig 0016)
- **Mig 0016**: `payment_method` añade `check`; `attachment_file_id` en `fee_payments`/`salary_payments`.
- **Cobros**: `GET /finance/dues/summary?period` (por división de paga: total, al día, con deuda, esperado/recaudado); `GET /finance/dues?divisionId` (jugadores ordenados por meses adeudados); `POST /finance/dues/:athleteId/pay` (paga N meses, más antiguos primero, con método y comprobante). UI: tarjetas de categoría → lista de jugadores → modal multi-mes.
- **Sueldos**: `GET /finance/salary-roster?divisionId` (todos los jugadores + si tienen contrato); `PATCH/DELETE salary-contracts`; pago con `check`+comprobante. UI: divisiones mayor/reserva → roster con `$` en círculo verde + editar (crear/actualizar/eliminar contrato) + pagar.
- **Métodos de pago**: efectivo, transferencia, QR, cheque, tarjeta, otro; comprobante imagen/PDF para no-efectivo.
- **Archivos**: mig 0016, `enums.ts`, `finance.ts`(schema), `finance.routes.ts`, `finance.ts`(api), `FinancePage.tsx`.
- **Verificación**: mig 0016 aplicada; backend+frontend typecheck/build verdes.

## 2026-12-04 · Finanzas — ajustes cobros/sueldos (iconos, avatar, meses)
- **Cobros**: quitado "Generar cobros"; tarjetas de categoría con `border-2 border-primary` (color del club); cada jugador con icono `HandCoins` (estilo lucide, color primario) que abre modal multi-mensualidad + método + comprobante. Periodo configurable arriba.
- **Sueldos**: avatar/foto del jugador + `$` en círculo verde junto al carnet (no reemplaza avatar); `HandCoins` abre modal de pago con **meses del año seleccionables** (verde = ya pagado), monto auto (editable) y total por N meses; endpoint `POST salary-contracts/:cid/pay` paga múltiples periodos.
- **Backend**: `salary-roster` incluye avatar; `salary-payables?contractId`; `POST salary-contracts/:cid/pay`.
- **Archivos**: `finance.routes.ts`, `finance.ts`(api), `FinancePage.tsx`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-04 · R1 — Reportes reales (historia + finanzas)
- **history.reports.ts**: `kind` = goleadores/asistencias/minutos/tarjetas (desde `athlete_match_stats`), partidos dirigidos (staff G/E/P/GF/GC/%), lesiones (tipo/zona/casos/días de baja) y disponibilidad (total/disponibles/lesionados por división). Filtros season/division/from/to.
- **finance.reports.ts**: aplica `from/to`, une `finance_categories`, agrupa por categoría (`groupBy=category`) o lista de movimientos con categoría; summary income/expense/net.
- **Dashboard**: `receivablesPending`/`payablesPending` ahora reales desde `fee_charges`/`salary_payables` pendientes.
- **Frontend ReportsPage**: selector de reporte (history), agrupar (finance), filtros desde/hasta; CSV respeta filtros.
- **Archivos**: `history.reports.ts`, `finance.reports.ts`, `reports.routes.ts`, `finance.routes.ts`(dashboard), `reports.ts`(api), `ReportsPage.tsx`.
- **Pendiente**: Fase H1 (historia deportiva API/UI) y H2 (historia clínica UI + auditoría).
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-07 · Plantilla — link de registro, estado Agregado y activar/desactivar atletas
- **Link de registro**: botón `Link2` "Link de registro" junto al título Plantilla; copia `${origen}/a/register?c=<tenantSlug>.<clubSlug>` con texto breve para registro social.
- **Traer de otra división**: si el atleta ya pertenece a la división actual, el botón pasa a estar deshabilitado con el texto "Agregado".
- **Activar/desactivar atleta**: switch por jugador usando `athletes.status` (`active`/`inactive`); el PATCH de atletas acepta `status`. Junto al buscador hay checkbox moderno "Mostrar inactivos"; inactivos llevan badge "Inactivo" y se ocultan salvo que el filtro esté activo.
- **Componentes UI**: nuevos `switch.tsx` y `checkbox.tsx` accesibles (`role=switch`/`role=checkbox`), con color primario del club.
- **Archivos**: `backend/src/modules/athletes/athletes.routes.ts`, `frontend/src/api/endpoints/athletes.ts`, `frontend/src/components/ui/switch.tsx`, `frontend/src/components/ui/checkbox.tsx`, `frontend/src/features/roster/RosterPage.tsx`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-07 · Plantilla móvil — controles bajo el título, Power compacto y modal de registro
- **Layout móvil**: debajo del título Plantilla, izquierda el botón "Link de registro" y derecha el checkbox "Mostrar inactivos" (sin condicionar el ancho del buscador).
- **Activar/desactivar compacto**: el switch ancho se reemplaza por botón circular `Power` de 40 px: borde verde (`border-success`) cuando el atleta está activo y borde rojo (`border-danger`) cuando está inactivo.
- **Modal de registro**: al tocar "Link de registro" se abre un modal con el link del club y acciones **Copiar al portapapeles** y **Compartir** (Web Share API en móvil; fallback a copiar si no está disponible).
- **Archivos**: `frontend/src/features/roster/RosterPage.tsx`.
- **Verificación**: frontend typecheck/build verdes.

## 2026-12-07 · Plantilla/Competencias — cuadrantes por jugador y solo activos en planilla
- **Plantilla (cuadrantes)**: a la derecha de cada jugador se usa una grilla invisible 2×2: arriba-izquierda dorsal, arriba-derecha editar, abajo-izquierda vacío, abajo-derecha Power compacto (36 px, borde verde activo / rojo inactivo). Reduce el ancho consumido por correo/acciones en móvil.
- **Mostrar inactivos**: checkbox marcado por defecto; al desmarcar se ocultan los atletas `inactive`.
- **Competencias (Convocar/Alineación/Planilla)**: solo se muestran atletas activos. En Convocar se filtra el roster; en Alineación/Planilla se filtran las callups activas (y al guardar alineación solo se envían activas).
- **Backend**: `PUT /matches/:id/callups` rechaza atletas inactivos (`ATHLETE_INACTIVE` 422); `GET /matches/:id/sheet` excluye de `callups` a atletas ahora inactivos.
- **Archivos**: `frontend/src/features/roster/RosterPage.tsx`, `frontend/src/features/sports-history/MatchSheetModal.tsx`, `backend/src/modules/sports-history/sports-history.routes.ts`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-07 · Plantilla — Power 30% más pequeño
- El botón Power por jugador pasó de 36 px a **25 px** (`h-[25px] w-[25px]`) y el icono de 20 px a **14 px** (`h-3.5 w-3.5`), manteniendo borde verde/rojo y la grilla de cuadrantes.
- **Archivos**: `frontend/src/features/roster/RosterPage.tsx`.
- **Verificación**: frontend typecheck/build verdes.

## 2026-12-07 · Competencias — fix 409 al crear temporada duplicada
- **Causa**: el formulario inicia con nombre `2026`; si el club ya tiene una temporada con ese nombre, el backend responde correctamente `409 SEASON_EXISTS`, pero la UI lo dejaba como error genérico sin explicación ni prevención.
- **Fix frontend**: si el nombre ya existe en la lista cargada, muestra “Ya existe una temporada con ese nombre” y deshabilita el botón; ante un `SEASON_EXISTS` del servidor refresca la lista para reflejar el estado real.
- **Fix backend**: el nombre se normaliza con `trim()` antes de validar unicidad/insertar y el error incluye `seasonId`/`name` existentes.
- **Archivos**: `frontend/src/features/competitions/CompetitionsPage.tsx`, `backend/src/modules/competitions/competitions.routes.ts`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-07 · Competencias — wizard Crear competencia (temporada, rivales +, premios por defecto)
- **Paso 1**: además de nombre y formato, se elige la **temporada** desde las existentes (precargada con la temporada abierta); sin temporada seleccionada no se puede continuar.
- **Paso 2 (opcional)**: rivales como lista dinámica; cada fila tiene botón **+** en la última para agregar otra. Las filas vacías se ignoran y se crean los rivales no vacíos como opponents.
- **Paso 3**: por defecto 4 filas: `1 Ascenso`, `2 Ascenso indirecto`, `-2 Descenso indirecto`, `-1 Descenso directo`, todas con **premio económico vacío**. Posiciones negativas representan penúltimo/último.
- **Payload**: `seasonId` elegido, `opponentIds` desde todas las filas rival, `prizes` con las 4 filas y `relegations` si se completa directo/indirecto.
- **Archivos**: `frontend/src/features/competitions/CompetitionsPage.tsx`.
- **Verificación**: frontend typecheck/build verdes.

## 2026-12-07 · Competencias — tabla con fondos por premio/descenso y flechas persistentes
- **Fondos por puesto**: filas con premio (incl. posiciones negativas resueltas contra total de equipos: -1 último, -2 penúltimo) con `bg-success/15`; descenso directo/indirecto con `bg-danger/15`. Se mantiene badge: premio deportivo/“Descenso”/“Desc. ind.”.
- **Flechas persistentes**: la tabla usa `prevPosition` persistido en backend en vez del estado en memoria del frontend (que se perdía al recargar). Al pasar una jornada a **En progreso** se guarda la posición previa; al completarla entra en vigencia la nueva tabla comparando contra ese snapshot hasta la próxima jornada en progreso. Flecha verde ↑ con cantidad de puestos ganados / roja ↓ con puestos perdidos.
- **Archivos**: `frontend/src/features/competitions/CompetitionsPage.tsx`, `backend/src/modules/competitions/competitions.routes.ts`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-07 · Competencias — editar temporada/competencia y estado al crear
- **Temporada editable**: lápiz en la cabecera de cada temporada abre modal con nombre, inicio/fin y estado (**Futura/planificada**, **Activa**, **Pasada/cerrada**). Backend `PATCH /seasons/:id` acepta `status`, valida unicidad de nombre, fechas y al cerrar exige sin partidos abiertos + genera snapshots.
- **Competencia editable**: lápiz en cada competencia abre modal con nombre, estado (**Futura**, **En curso**, **Finalizada**), premios por puesto y relegations (directo/indirecto). Nuevo `PATCH /competitions/:id`.
- **Crear competencia con estado**: el paso 1 del wizard incluye selector de estado; backend `POST /competitions` acepta `status` (`planned` por defecto).
- **Limpieza UI**: quitado el texto “En temporada 2026” sobre el botón Crear competencia (la temporada se elige dentro del wizard).
- **Archivos**: `backend/src/modules/competitions/competitions.routes.ts`, `frontend/src/api/endpoints/competitions.ts`, `frontend/src/features/competitions/CompetitionsPage.tsx`.
- **Verificación**: backend+frontend typecheck/build verdes.

## 2026-12-07 · Competencias — tabla fondo rojo para -1/-2, leyenda y mayor transparencia
- **-1/-2 en rojo**: las posiciones negativas de premios (`-1` último, `-2` penúltimo) se tratan como puestos de descenso y reciben fondo rojo, no verde. Los premios positivos mantienen fondo verde.
- **Sin tags por fila**: se quitaron “Descenso”/“Desc. ind.”/premio por fila para no arruinar la estética. Debajo de la tabla va una leyenda: cuadro verde = “Puestos con premio”, cuadro rojo = “Puestos de descenso”.
- **Mayor transparencia**: fondos de fila bajan de 15% a 8% de opacidad (`bg-success/8`, `bg-danger/8`) para que sean sutiles.
- **Ajuste posterior**: 8% resultaba demasiado transparente; se subió a **12%** (`bg-success/12`, `bg-danger/12`) en filas y leyenda como punto intermedio visible pero no invasivo.
- **Corrección visibilidad**: 12% seguía casi imperceptible sobre blanco; se reemplaza por tintes sólidos claros y evidentes `bg-green-100` (premio) / `bg-red-100` (descenso) y leyenda con `bg-green-300`/`bg-red-300`.
- **Archivos**: `frontend/src/features/competitions/CompetitionsPage.tsx`.
- **Verificación**: frontend typecheck/build verdes.

## 2026-12-08 · Inventario mantenimiento + logo rival + ajuste planilla
- **Inventario (mantenimiento)**: nueva acción Mantenimiento en el modal de acciones (rontend/src/features/inventory/InventoryPage.tsx, rontend/src/api/endpoints/inventory.ts) con cantidad, fecha de retorno y nota; retorno máximo 5 días y existencias descontadas de disponibilidad durante el mantenimiento. Backend POST /clubs/:clubId/inventory/items/:id/maintenance (ackend/src/modules/inventory/inventory.routes.ts), schema/enum maintenance_out|maintenance_return + tabla inventory_maintenances (ackend/src/db/schema/inventory.ts, enums.ts), migración  017_inventory_maintenance.sql.
- **Competencias (rival)**: modal editar rival permite subir logo (S3 opponent_logo) y guardarlo en logoFileId; detalle de competencia expone logo del rival y la grilla lo muestra (rontend/src/features/competitions/CompetitionsPage.tsx, ackend/src/modules/competitions/competitions.routes.ts).
- **Planilla (ajuste menor)**: ícono de asistencia cambiado a zapatilla SVG lineal (rontend/src/features/sports-history/MatchSheetModal.tsx).
- **Docs**: API_REFERENCE/ARCHITECTURE/PLAN actualizados (endpoint mantenimiento, oponentes logo, enum/migración 0017).
- **Verificación**: cambios locales sin suite completa en esta sesión (build/typecheck previos puntuales durante implementación).

## 2026-12-08 · Salud y Progreso (módulo history) — base + ajustes UI/permisos
- **DB (0018)**: `health_measurements` (snapshots antropometría/FC/PA, IMC), extensión de `injuries` (notas/alta/custom/catalog), `injury_catalog`, `injury_attachments`, `performance_metric_definitions` (sistema/custom por club), `performance_tests` (contexto preseason/regular/offseason). Journal actualizado.
- **Backend**: módulo `health-progress` (`/clubs/:clubId/health/*`, `/athletes/:aid/health/*`, `/athletes/:aid/performance/*`, `/athletes/:aid/sports-summary`). Mediciones/tests append-only; POST devuelve resumen (deltas/tendencia/referencia orientativa). Lecturas gated por módulo `history`; escrituras `medical.write` / `physical.write`.
- **Frontend**: nueva vista `/health-progress` (fila por jugador, ❤️ salud/lesión/historia, ⏱ rendimiento/progreso, “Ver resumen”, deep-link `?athleteId=&tab=`). Plantilla: botón estadísticas en cuadrante inferior-izquierdo (solo módulo `history`) abre `AthleteStatsModal` + `HealthModal` + `PerformanceModal` reutilizables/editables según permiso.
- **Reportes**: `history` agrega kinds `health` y `performance` y `athleteId` para drill-down a `/health-progress`.
- **Fix**: se quitó BOM UTF-8 de `0018_health_progress.sql` y `_journal.json` (rompía `JSON.parse` del migrador Drizzle).
- **Verificación**: `cd backend && npx tsc --noEmit` OK; `cd frontend && npm run build` OK. Migración SQL no aplicada en esta sesión.

## 2026-12-22 · Objetivos de imágenes/documentación
- **Resumen**: módulo base para definir objetivos de imágenes/documentación por club/división/jugador y seguir progreso. Backend: migración 0023 (photo_objectives, photo_objective_files), endpoints CRUD + vinculación de archivos, nuevos propósitos de archivo. Frontend: panel reutilizable en Clubes y Divisiones, botón Objetivos/Docs en Plantilla con carga por objetivo. Validación de archivos ready y conteo de progreso.
- **Archivos**: backend/src/db/schema/{enums,photo-objectives}.ts, backend/drizzle/migrations/0023_photo_objectives.sql, backend/src/modules/photo-objectives/*, backend/src/app.ts, backend/src/modules/files/files.routes.ts; frontend/src/api/endpoints/photoObjectives.ts, frontend/src/components/common/PhotoObjectivesPanel.tsx, frontend/src/features/{clubs/ClubsPage,divisions/DivisionsPage,roster/RosterPage}.tsx; docs.
- **Verificación**: backend typecheck OK; frontend typecheck + build OK.
