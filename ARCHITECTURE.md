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
Pendiente Fase 5. QR estático (endpoint único `/public/attendance/checkin` sin token) → Google OAuth → `LocationPrompt` → `POST /public/attendance/locate` con `{lat,lng,accuracy}` → geofence haversine contra la sede de las sesiones `open` elegibles → marca `present`/`late` en A/B/C que correspondan. Ver PLAN §8 F5.
### 5.4 Atleta: justificación (public token)
Pendiente Fase 5.

## 6. Almacenamiento de archivos
Pendiente Fase 2 (MinIO presign/confirm/download, dos clientes S3).

## 7. Jobs programados
Pendiente Fases 5-7. `JOBS_ENABLED` presente en env.

## 8. Migraciones y despliegue
- Drizzle Kit SQL versionado en `backend/drizzle/migrations`.
- `0000_extensions` (citext, pgcrypto, btree_gist), `0001_core` (tablas F1).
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
