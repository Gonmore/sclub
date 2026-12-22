# ARCHITECTURE.md — SClub

## 1. Visión general
Plataforma SaaS multitenant y multideporte para la gestión integral de clubes. Backend Node.js/TypeScript (Fastify 5) + PostgreSQL (Drizzle ORM, migraciones SQL versionadas) + MinIO (S3) + Frontend React/TypeScript PWA. Despliegue con Docker Hub + deploy.sh hacia Ubuntu con Nginx/PostgreSQL/MinIO compartidos (red docker `red-interna`).

## 2. Diagrama de despliegue
Ver `PLAN.md` §2.1. Topología: Nginx compartido enruta `/` a frontend-sclub (nginx:alpine) y `/api` a backend-sclub (Fastify). Backend usa PostgreSQL compartido y MinIO bucket privado. Google OAuth con redirect único en backend.

## 3. Componentes
- `backend-sclub`: API REST `/api/v1`, Fastify 5, zod, Drizzle ORM, JWT access + refresh cookie, Google OAuth.
- `frontend-sclub`: React/Vite/TypeScript PWA, servido por nginx:alpine en producción.
- `backend-migrate` / `backend-seed`: perfiles `tools` para migraciones/seed.
- PostgreSQL ≥ 15 (citext, pgcrypto, btree_gist), MinIO, Google OAuth.

## 4. Multitenancy y autorización
- Fase 1: `users`, `tenants`, `tenant_memberships`, `audit_logs`.
- Niveles: Platform Admin (`/platform/*`), tenant owner/admin/member (F2+ enforcement completo en contexto de club).
- Cupos comerciales definidos en tenant (`max_clubs`, `max_modules_per_club`); validación de uso real se completa en Fase 2 cuando existan clubes/módulos.

## 5. Flujos de autenticación
### 5.1 Staff con Google (Authorization Code + PKCE, oauth_states, JIT parcial F1)
Implementado: `/auth/google/start` crea `oauth_state` (purpose `staff_login`, nonce, PKCE), redirige a Google; callback valida state/id_token/email_verified, exige usuario existente/activo, vincula `google_sub` si falta, emite access + refresh cookie y redirige a `${WEB_ORIGIN}/auth/callback`.
### 5.2 Login local + refresh rotativo
Implementado: `/auth/login` (argon2id), `/auth/refresh` rotación con detección de reutilización por familia, `/auth/logout`, `/auth/password`, `/me`.
### 5.3 Atleta: check-in QR estático + ubicación
Implementado F5. QR estático (endpoint único `/public/attendance/checkin` sin token) → Google OAuth → `LocationPrompt` → `POST /public/attendance/locate` con `{lat,lng,accuracy}` → geofence haversine contra la sede de las sesiones `open` elegibles → marca `present`/`late` en A/B/C que correspondan. Ver PLAN §8 F5.
### 5.4 Atleta: justificación (public token)
Implementado F5. `GET /public/absence/start?c=<tenantSlug>.<clubSlug>` → `oauth_state{absence_request}` → Google → callback resuelve `athletes.email` en el tenant → emite **public token** (scope `absence_request`, `athleteId`, `clubId`) en el fragmento `#token=` → `POST /public/absence/requests`.

### 5.5 Atleta ↔ cuenta Google (asociación para asistencia)
- **No se guarda `google_sub` del atleta**. La asociación es **por email**: `athletes.email` debe coincidir con el email de la cuenta Google usada al escanear el QR.
- Flujo: QR estático `/public/attendance/checkin` → Google OAuth (`select_account`) → callback `attendance_checkin` → `exchangeGoogleCode` valida `email_verified` → busca `athletes` por `email` dentro del tenant → emite public token `attendance_locate` → `POST /public/attendance/locate` marca `present`/`late`.
- Si el email no existe en `athletes` → `ATHLETE_NOT_FOUND`. Un atleta sin `email` no puede hacer check-in (se le marca manual).
- El staff/admin registra el email del atleta en `Plantilla` (campo email); ese es el vínculo. Cambiar el email requiere re-verificar en el próximo check-in.

## 6. Almacenamiento de archivos
Implementado F2. MinIO presign/confirm/download, dos clientes S3 (interno/firma), claves por tenant/purpose.

## 7. Jobs programados
Implementado F5–F7. `JOBS_ENABLED`. generateSessions, autoClose, generateFeeCharges/SalaryPayables/SponsorshipInstallments, purgeOauthStates (advisory locks, idempotentes).

## 8. Migraciones y despliegue
- Drizzle Kit SQL versionado en `backend/drizzle/migrations`.
- `0000_extensions` (citext, pgcrypto, btree_gist), `0001_core` (F1), `0002`–`0020` (clubes, plantillas, competencias, inventario, asistencia, finanzas, históricos, config competencias, prev_position, match clock, athlete register, división fee, payment check, mantenimiento de inventario, salud/progreso, ubicación de asistencia, ubicaciones guardadas).
- `db/migrate.ts` usa advisory lock `sclub:migrations`.
- `deploy.sh` lee `deploy.env`, build/push, pull remoto, corre `backend-migrate` antes de `up -d`, seed opcional por `RUN_SEED_ON_DEPLOY`.
- Compose prod usa red externa `red-interna` y profile `tools`.

## 9. Decisiones de arquitectura (ADR)
| ID | Fecha | Decisión | Estado |
|----|-------|----------|--------|
| D1–D14 | 2026-11-28 | Ver PLAN.md §1 | Confirmadas por usuario para iniciar implementación |

## 10. Estado de implementación
| Fase | Alcance | Estado | Fecha |
|------|---------|--------|-------|
| 1 | Fundaciones, Auth, Platform Admin | Cerrada | 2026-11-30 |
| 2 | Clubes, módulos, personal, archivos, contexto | Cerrada | 2026-11-30 |
| 3 | Plantillas + Temporadas/Competencias | Cerrada | 2026-11-30 |
| 4 | Inventario + Reportes Base | Cerrada | 2026-11-30 |
| 5 | Asistencia | Cerrada | 2026-11-30 |
| 6 | Finanzas | Cerrada | 2026-11-30 |
| 7 | Históricos + endurecimiento | Cerrada | 2026-12-01 |

## 11. Operación
- **Backups**: `infra/backup.sh` (pg_dump por tenant + `mc mirror` del bucket MinIO) vía cron diario; retención 7 días.
- **Rotación de secretos**: `JWT_ACCESS_SECRET`, `PUBLIC_TOKEN_SECRET`, `DEVICE_COOKIE_SECRET`, `S3_*`, `GOOGLE_*` en `.env`/`deploy.env`; rotación de refresh revoca familias.
- **Smoke tests**: `scripts/smoke.sh` (`/health`, login, `/me`, tenants) post-deploy.
- **Rate limits**: `RATE_LIMIT_GLOBAL_PER_MIN`, `RATE_LIMIT_AUTH_PER_MIN`, `RATE_LIMIT_PUBLIC_PER_MIN` (ajustar en producción).
- **Logs**: pino JSON; `LOG_LEVEL` por env.
- **Seed demo**: `SEED_DEMO_DATA=1` + `RUN_SEED_ON_DEPLOY=1` crean tenant `demo` / club `demo-fc` con datos en todos los módulos y usuarios de varios roles (ver `users_seed.md`).

## 12. Convenciones de UI (PWA móvil) — obligatorio
- **Todas las vistas** deben verse bien a **360 px** (móvil) y 1280 px (escritorio). Base `grid grid-cols-1 lg:grid-cols-[...]`; filas `flex-col sm:flex-row` o una línea con `truncate`; acciones `w-full sm:w-auto`; targets táctiles ≥ 44 px; sin scroll horizontal; `pb` seguro.
- **Todos los modales** usan `components/ui/dialog.tsx`: `w-[92vw] max-w-md max-h-[85vh] overflow-y-auto`, cabecera fija, cuerpo con scroll, acciones `flex-col sm:flex-row`. No crear modales ad-hoc.
- **Validación de formularios**: nunca mostrar el genérico "Invalid request". El backend (src/plugins/errors.ts) traduce issues de Zod a Campo: es requerido/... y los incluye en error.message; el cliente (rontend/src/api/client.ts) muestra ese mensaje. En formularios nuevos/edición: validar campos requeridos antes de enviar, marcar *, mostrar error inline por campo y no bloquear el botón solo por disabled sin feedback (permitir submit → mostrar errores).
- **Codificación de textos UI**: todo archivo fuente/UI debe guardarse en **UTF-8** (sin mojibake tipo Ã³, Ã±, Â·). No pegar/reescribir textos con encoding dañado; verificar con búsqueda de Ã|Â|â€ antes de cerrar cambios.
- **Menú y permisos**: el nav se renderiza según rol/permisos y módulos del contexto (/me/context); mientras el contexto carga o no está resuelto, no ocultar la navegación base (evita el caso “solo Inicio/Cerrar sesión”).
- **Verificación por fase**: revisar cada vista nueva a 360 px y 1280 px antes de cerrar.

## 13. Refinamientos de competencias (FIFA-like) — 2026-12-02/03
- **Config de competencia**: `team_count`, `group_count`, `prizes[{position,sporting,economic}]`, `relegations{directTo,indirectTo}`, `qualifiers`, `bracket_pairs`.
- **Rivales**: `competition_teams.status(active/relegated/promoted)`, `source(manual/copied/promoted)`, `carried_from_id`, `prev_position` (flechas persistentes).
- **Jornadas**: `matchday` por ronda (1–18 para 10 equipos ida/vuelta, 5 partidos/jornada); `POST /competitions/:id/matchdays/:md/status` (completed/in_progress/pending) actualiza `prev_position` al completar.

## 14. Salud y Progreso (módulo history) — 2026-12-08
- **Vista** `/health-progress` (nav visible solo con módulo `history`): listado por jugador (fila) con disponibilidad derivada de lesiones activas/rehab, última medición y acciones ❤️ (salud/lesión/historia) / ⏱ (rendimiento/progreso) / Ver resumen. Deep-link `?athleteId=&tab=`.
- **Plantilla**: botón de estadísticas en cuadrante inferior-izquierdo (solo módulo `history`) abre modal resumen deportivo+salud+progreso con acceso a los mismos modales editables.
- **Datos**: `health_measurements` (snapshot antropométrico/FC/PA), extensiones de `injuries` + `injury_attachments` + catálogo `injury_catalog`, `performance_metric_definitions` (sistema/custom por club) y `performance_tests` (sesión, contexto `preseason|regular|offseason`).
- **Reglas**: mediciones/tests son append-only; POST de medición/test devuelve resumen (deltas/tendencia, referencia orientativa no diagnóstica). Disponibilidad médica se deriva de lesiones (no usa `athletes.status` admin). Reportes `history` incluyen `health`/`performance` y `athleteId` para drill-down a la vista individual.
- **Permisos**: lecturas gated por módulo `history`; escrituras `medical.write` (salud/lesiones) y `physical.write` (rendimiento/métricas).
- **UI**: selector `< Jornada X / N >` centrado con fecha/estado; partido 1 fila `H h : a A (OK)`; completado propio → nota (historial), ajeno → editar; propio borde sólido + Preparar abajo; tabla con flechas a la derecha del nombre; rivales grid con lápiz (modal activar/desactivar/relegar/nombre/logo).
- **Seed demo**: `Liga Clausura 2026` (10 equipos, 18 jornadas, md1–4 completadas, md5 en progreso, resto pendiente).

