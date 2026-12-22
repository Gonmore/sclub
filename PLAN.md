# PLAN.md — SClub: Gestión Integral de Clubes Deportivos (Multitenant / Multideporte)

> Documento maestro. Se ejecuta **por fases pequeñas y verificables**. No se genera código de la Fase N+1 sin confirmación explícita.
> Documentos vivos asociados (en la raíz del proyecto `C:\Users\arman\Gon_local\Desarrollos\SClub`): `PLAN.md` (copia de este archivo), `ARCHITECTURE.md`, `API_REFERENCE.md`, `bitacora.md`.

---

## PASO 0 — Documentos en la raíz (primera acción del agente de implementación, antes de la Fase 1)

1. Copiar este archivo íntegro a `SClub/PLAN.md`.
2. Crear `SClub/ARCHITECTURE.md`, `SClub/API_REFERENCE.md` y `SClub/bitacora.md` con los esqueletos definidos en el **§12** de este plan.
3. No crear ningún otro archivo hasta que el usuario confirme el inicio de la Fase 1.

---

## 0. Reglas de ejecución

1. Una fase por vez. Cada fase termina con: migración generada y aplicada, typecheck y build en verde, tests de la fase en verde, `bitacora.md` + `API_REFERENCE.md` + sección "Estado" de `ARCHITECTURE.md` actualizados.
2. **Cero hardcoding**: secretos, URLs, puertos, CORS, buckets, credenciales, OAuth, TTLs y defaults de tenant salen de variables de entorno validadas con zod (`backend/src/config/env.ts`, `frontend/src/config/env.ts`). Si falta una variable requerida, el proceso no arranca. (El `deploy.sh` actual de Farmasnt y su `docker-compose.local.yml` tienen usuario, IP y secretos hardcodeados: en SClub pasan a `deploy.env` / `.env`.)
3. Migraciones **solo** con `drizzle-kit generate` (SQL explícito y versionado en `backend/drizzle/migrations`). Prohibido `drizzle-kit push` en entornos compartidos. Una migración ya mergeada no se edita: se crea otra.
4. Toda tabla de negocio lleva `tenant_id`. Toda consulta pasa por el "scope" de tenant/club (§2.4).
5. Los atletas **nunca** tienen usuario ni rol en el panel; solo interactúan mediante los flujos públicos ligeros (check-in por QR estático + ubicación y justificación) validados con Google OAuth.
6. **UI móvil primero (PWA)**: todas las vistas y modales deben funcionar a 360 px de ancho. Layout base `grid-cols-1` y `lg:grid-cols-[...]`; filas `flex-col sm:flex-row` o de una línea con `truncate`; acciones `w-full sm:w-auto`; objetivos táctiles ≥ 44 px; sin desbordes horizontales; padding inferior seguro. **Todos los modales** usan `components/ui/dialog.tsx` con `w-[92vw] max-w-md max-h-[85vh] overflow-y-auto`, cabecera fija y cuerpo con scroll; acciones `flex-col sm:flex-row`. Verificación: revisar cada vista a 360 px y 1280 px.

---

## 1. Decisiones tomadas (confirmar antes de la Fase 1)

| # | Decisión | Motivo |
|---|----------|--------|
| D1 | **Fastify 5 + TypeScript** (no NestJS) con plugins por dominio y `fastify-type-provider-zod`. | Menos magia/decoradores, arranque rápido, módulos simples de ejecutar por fases y fácil de seguir para modelos gratuitos. |
| D2 | Multitenancy en **base de datos compartida y esquema compartido** con `tenant_id` en cada tabla y scope obligatorio en la capa de servicio. RLS de Postgres queda fuera del alcance. | Simplicidad operativa con un solo PostgreSQL compartido en el servidor. |
| D3 | Módulos facturables: `attendance`, `finance`, `history` (Históricos = 1 módulo con 2 submódulos). El **Módulo Base siempre está activo y NO cuenta** en `max_modules_per_club` (rango válido 0..3). | Coincide con "módulos extra contratados". |
| D4 | Superar un cupo responde **HTTP 409** con `code` `QUOTA_CLUBS_EXCEEDED` / `QUOTA_MODULES_EXCEEDED` y `details: { limit, used }`. Reducir un cupo por debajo del uso actual → 409 `QUOTA_BELOW_USAGE`. Los clubes archivados no cuentan. | Errores explícitos y accionables por la UI. |
| D5 | El **atleta pertenece al tenant**; se inscribe a divisiones vía `roster_entries` (puede estar en varias, p. ej. Sub-15 + Mayor). Solo una inscripción por club es `is_billing_primary`. | Evita cobros duplicados; habilita jugadores excepción. |
| D6 | La mensualidad **no se prorratea**: se genera si la inscripción estuvo activa algún día del periodo. | Regla simple; parametrizable luego. |
| D7 | Contadores de sesión en vivo y **QR estático** (endpoint único permanente) por **polling (3 s)** desde `GET /live`, no WebSockets/SSE. | Robusto detrás de Nginx y simple. |
| D8 | Frontend y API bajo el **mismo dominio** (`/` → frontend, `/api` → backend) para una cookie httpOnly de refresh con `SameSite=Lax`. Configurable por env si se separan. | Seguridad y simplicidad del flujo OAuth. |
| D9 | Sin correos en el MVP: las solicitudes de justificación pendientes se ven como badge en la app. El reseteo de contraseña lo hace un admin (temporal + `must_change_password`). | Menos infraestructura. |
| D10 | El frontend de producción se sirve con **nginx:alpine** (estáticos + fallback SPA) en lugar de `vite preview` (Farmasnt). | Producción correcta y un service worker predecible. |
| D11 | Dinero en `numeric(14,2)`; la aritmética del servicio usa centavos enteros (`lib/money.ts`). Moneda, tz y locale por tenant con defaults de env (`DEFAULT_CURRENCY`, `DEFAULT_TIMEZONE`, `DEFAULT_LOCALE`). | Precisión y cero hardcoding. |
| D12 | Datos clínicos restringidos a `medical.read`/`medical.write` y **auditados al leerlos**. El resto del personal solo ve la "disponibilidad" (`available`/`injured`/`rehab`). | Privacidad de la salud. |
| D13 | Sin impersonación del Platform Admin (fuera del alcance). | Seguridad. |
| D14 | PostgreSQL ≥ 15 (`NULLS NOT DISTINCT`), con las extensiones `citext`, `pgcrypto` y `btree_gist`. | Integridad (unicidad y no solapamiento de rangos). |

---

## 2. Arquitectura general

### 2.1 Topología

```
                   ┌──────────────────────── Servidor Ubuntu (red docker externa: red-interna) ─────────────────────────┐
 Navegador / PWA   │  Nginx (compartido, TLS)                                                                            │
 ─────────────────►│   ├─ https://<APP_DOMAIN>/        → frontend-sclub:${FRONTEND_PORT}  (nginx:alpine, estáticos SPA)   │
                   │   ├─ https://<APP_DOMAIN>/api/    → backend-sclub:${API_PORT}        (Fastify, Node 22)              │
                   │   └─ https://<S3_DOMAIN>/         → minio:9000 (compartido; URLs prefirmadas)                        │
                   │  backend-sclub ──► postgres (compartido)   backend-sclub ──► minio (bucket privado ${S3_BUCKET})     │
                   │  backend-migrate / backend-seed (profile "tools", ejecución única en el deploy)                      │
                   └─────────────────────────────────────────────────────────────────────────────────────────────────────┘
 Google OAuth 2.0 / OIDC ◄── backend (login de personal + identidad ligera de atletas; un solo redirect URI)
```

### 2.2 Stack

- **Backend**: Node 22, TypeScript 5 (ESM, `module: NodeNext`), Fastify 5, zod + `fastify-type-provider-zod`, `@fastify/{cors,helmet,cookie,rate-limit,swagger,swagger-ui,multipart}`, `drizzle-orm` + `pg`, `drizzle-kit`, `jose` (JWT), `google-auth-library` (id_token + canje del code con PKCE), `@node-rs/argon2`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, `node-cron`, `date-fns` + `@date-fns/tz`, `pino`. Tests: `vitest` + `fastify.inject` contra un PostgreSQL real (`sclub_test`).
- **Frontend**: Vite + React 18 + TypeScript, React Router 6 (data router), TanStack Query 5, Zustand, react-hook-form + zod, Tailwind CSS 3 + componentes estilo shadcn/ui (Radix), lucide-react, recharts, `qrcode.react`, `vite-plugin-pwa` (Workbox), `@fontsource/inter`, `@fontsource/barlow-condensed`.
- **Infra**: Docker multi-stage, `docker-compose.local.yml`, `docker-compose.yml` (producción con imágenes de Docker Hub), `deploy.sh` adaptado, ejemplo de site config para Nginx.

### 2.3 Capas del backend

`routes (zod + preHandlers auth/permiso/módulo)` → `service (reglas, transacciones)` → `db (Drizzle)`. Cada dominio en `src/modules/<dominio>/{x.routes.ts, x.service.ts, x.schemas.ts}`. Los errores de negocio se lanzan con `AppError(code, httpStatus, message, details)` y un plugin los serializa.

### 2.4 Multitenancy, autorización y módulos

- **Identidad**: `users` global (email único `citext`). Pertenencia: `tenant_memberships.role ∈ {owner, admin, member}`.
- **Niveles de acceso**:
  1. `users.is_platform_admin` → solo `/platform/*` (crea tenants y define cupos).
  2. `tenant owner/admin` → todo dentro de su tenant.
  3. `staff_members.is_club_admin` → todo dentro de ese club.
  4. `staff_assignments` (división + rol) → permisos de `staff_roles.permissions` acotados a esa división. Para recursos de nivel club (inventario, finanzas) basta el permiso en cualquier asignación de ese club.
- **Catálogo de permisos** (`src/lib/permissions.ts`): `club.manage`, `roster.read`, `roster.write`, `staff.read`, `staff.write`, `competition.read`, `competition.write`, `match.events.write`, `inventory.read`, `inventory.write`, `attendance.read`, `attendance.manage`, `finance.read`, `finance.write`, `history.read`, `medical.read`, `medical.write`, `physical.write`, `reports.read`.
- **Resolución de la petición**: las rutas de club son `/api/v1/clubs/:clubId/...`. El preHandler `clubContext` carga el club → tenant, verifica que el tenant esté `active`, calcula los permisos efectivos (caché por petición) y los expone en `req.ctx = { tenantId, clubId, userId, perms: Map<divisionId|'*', Set<perm>> }`. Un recurso de otro tenant responde **404**.
- **Gating de módulos**: `requireModule('attendance'|'finance'|'history')` → 403 `MODULE_NOT_ENABLED`. Desactivar un módulo **no borra datos**.
- **Cupos**: crear/restaurar clubes y activar módulos se hace en una transacción con `SELECT ... FROM tenants WHERE id=$1 FOR UPDATE`.

### 2.5 Autenticación

- **Personal / admins**: access JWT (HS256, `JWT_ACCESS_TTL`, en memoria del frontend) + refresh token opaco (cookie httpOnly, `Path=/api/v1/auth`, rotación con detección de reutilización por `family_id`).
- **Google OAuth (principal)**: Authorization Code + PKCE, `prompt=select_account`, scopes `openid email profile`. El `state` = id de una fila en `oauth_states` (un solo uso, TTL) con `purpose ∈ {staff_login, attendance_checkin, absence_request}`. **Un solo** redirect URI (`GOOGLE_REDIRECT_URI`). Se exige `email_verified=true`.
  - Login de personal: debe existir un `user` activo **o** un `staff_member` activo con ese email (JIT: se crea el `user` y se vincula). El primer login vincula `google_sub`; si cambia → `GOOGLE_ACCOUNT_MISMATCH`.
- **Login local (alternativo)**: email + contraseña (argon2id), rate limit por IP+email, error genérico `INVALID_CREDENTIALS`.
- **Atletas (sin rol)**: el callback de Google resuelve `athletes.email` dentro del tenant (**asociación por email; no se almacena `google_sub` del atleta**). Check-in ⇒ flujo público con **QR estático** (endpoint único) + **ubicación**: tras Google, el frontend pide geolocalización y el backend la contrasta con el geofence de la sede de las sesiones `open` para marcar `present`/`late` en la sesión A/B/C que corresponda; luego redirige al resultado público. Justificación ⇒ **public token** JWT (`PUBLIC_TOKEN_SECRET`, `PUBLIC_TOKEN_TTL_MINUTES`, `scope=absence_request`, `athleteId`, `clubId`) en el fragmento de la URL (`#token=`), válido solo en `/api/v1/public/absence/*`.

### 2.6 Archivos (MinIO / S3)

- Bucket privado `${S3_BUCKET}`. Claves `tenants/{tenantId}/clubs/{clubId}/{purpose}/{yyyy}/{mm}/{uuid}.{ext}`.
- Subida: `POST /files/presign` → PUT prefirmado (`S3_PRESIGN_TTL_SECONDS`) → el navegador sube directo → `POST /files/:id/confirm` (HEAD: tamaño/MIME). Descarga: `GET /files/:id/url` → GET prefirmado autorizado por `purpose` (médico ⇒ `medical.read`).
- Dos clientes S3: uno interno (`S3_ENDPOINT`) y otro de firma (`S3_PUBLIC_ENDPOINT`, accesible desde el navegador). CORS de MinIO para el origen web.
- MIME permitidos: imágenes `image/jpeg|png|webp` ≤ `UPLOAD_MAX_MB_IMAGE`; documentos `application/pdf` + imágenes ≤ `UPLOAD_MAX_MB_DOCUMENT`.

### 2.7 Jobs (`src/jobs`, `node-cron`, solo si `JOBS_ENABLED=true`)

Cada job toma un `pg_try_advisory_lock` y es **idempotente**:
- `attendance.generateSessions` (diario, próximos `ATTENDANCE_GENERATE_DAYS_AHEAD` días; unique `schedule_id + scheduled_start`).
- `attendance.autoClose` (cada 5 min; `checkin_closes_at + ATTENDANCE_AUTO_CLOSE_GRACE_MINUTES < now()`).
- `finance.generateFeeCharges` / `finance.generateSalaryPayables` / `finance.generateSponsorshipInstallments` (diarios).
- `maintenance.purgeOauthStates` (diario).

### 2.8 Convenciones de API

- Base `/api/v1`, JSON camelCase, fechas ISO 8601 (`date` = `YYYY-MM-DD` en la tz del tenant), dinero como string decimal `"200.00"`.
- Listas: `?page=1&pageSize=20` (máx. 100) → `{ data, meta: { page, pageSize, total } }`.
- Error: `{ error: { code, message, details?, requestId } }`.
- HTTP: 200/201/204; 400 `VALIDATION_ERROR`; 401 `UNAUTHENTICATED`; 403 `FORBIDDEN` | `MODULE_NOT_ENABLED` | `TENANT_SUSPENDED` | `PASSWORD_CHANGE_REQUIRED`; 404 `NOT_FOUND`; 409 duplicados, conflictos de estado y cupos; 422 `BUSINESS_RULE_VIOLATION`-like (códigos específicos); 429 `RATE_LIMITED`; 500 `INTERNAL_ERROR`.
- Mutaciones sensibles → `audit_logs`. OpenAPI en `/api/docs` solo si `API_DOCS_ENABLED=true`.

---

## 3. Estructura exacta de carpetas

```
SClub/
├─ PLAN.md · ARCHITECTURE.md · API_REFERENCE.md · bitacora.md
├─ .gitignore · .editorconfig · .env.example · deploy.env.example
├─ deploy.sh                          # adaptado: lee deploy.env, build/push, migrate drizzle, up -d, seed opcional
├─ docker-compose.yml                 # PRODUCCIÓN: imágenes Docker Hub, red externa red-interna, profiles tools
├─ docker-compose.local.yml           # DESARROLLO: backend/frontend hot reload + profile "infra" (postgres, minio, minio-init)
├─ infra/
│  ├─ nginx/sclub.conf.example
│  └─ minio/init-bucket.sh
├─ backend/
│  ├─ Dockerfile · .dockerignore · docker-entrypoint.sh
│  ├─ package.json · tsconfig.json · tsconfig.build.json · drizzle.config.ts · vitest.config.ts
│  ├─ drizzle/migrations/             # *.sql de drizzle-kit + meta/_journal.json + snapshots
│  ├─ src/
│  │  ├─ server.ts · app.ts
│  │  ├─ config/env.ts
│  │  ├─ db/
│  │  │  ├─ client.ts · migrate.ts · seed.ts
│  │  │  ├─ seed-data/disciplines.ts
│  │  │  └─ schema/
│  │  │     ├─ _shared.ts · enums.ts · index.ts · relations.ts
│  │  │     ├─ platform.ts · tenancy.ts · audit.ts · files.ts
│  │  │     ├─ clubs.ts · people.ts · competitions.ts · inventory.ts
│  │  │     └─ attendance.ts · finance.ts · sports-history.ts · medical.ts
│  │  ├─ plugins/ errors.ts · security.ts · auth.ts · tenant-context.ts · swagger.ts
│  │  ├─ lib/ errors.ts · crypto.ts · jwt.ts · google-oauth.ts · s3.ts · money.ts · dates.ts · permissions.ts ·
│  │  │       audit.ts · locks.ts · pagination.ts · csv.ts · device.ts
│  │  ├─ jobs/ scheduler.ts · attendance.jobs.ts · finance.jobs.ts · maintenance.jobs.ts
│  │  └─ modules/
│  │     ├─ health/ · auth/ · me/ · platform/ · tenants/
│  │     ├─ clubs/ (clubs, divisions, venues, modules) · disciplines/ · staff/ · files/
│  │     ├─ athletes/ (athletes, guardians, roster)
│  │     ├─ competitions/ (seasons, opponents, competitions, fixtures, matches, standings, lib/)
│  │     ├─ inventory/
│  │     ├─ attendance/ (schedules, sessions, records, requests) + public/
│  │     ├─ finance/ (… + ledger.ts + hooks.ts)
│  │     ├─ sports-history/ (callups, lineup, match-staff, events, stats, snapshots, lib/)
│  │     ├─ medical/
│  │     └─ reports/ (registry.ts, reports.routes.ts, base|attendance|finance|history.reports.ts)
│  └─ tests/ setup.ts · factories.ts · <dominio>.test.ts
└─ frontend/
   ├─ Dockerfile · nginx.conf · .dockerignore
   ├─ package.json · tsconfig.json · tsconfig.node.json · vite.config.ts · tailwind.config.ts · postcss.config.js · index.html
   ├─ public/ favicon.svg · robots.txt · icons/{icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png}
   └─ src/
      ├─ main.tsx · App.tsx · router.tsx · pwa.ts
      ├─ config/env.ts · styles/index.css
      ├─ api/ client.ts · queryKeys.ts · types.ts · endpoints/<dominio>.ts
      ├─ stores/ auth.store.ts · context.store.ts
      ├─ hooks/ usePermissions · useModuleEnabled · useMediaQuery · useInstallPrompt · useFileUpload
      ├─ lib/ format.ts · validators.ts · status.ts
      ├─ components/
      │  ├─ ui/ button · input · select · combobox · textarea · checkbox · switch · dialog · sheet · tabs · badge · card ·
      │  │      skeleton · toast · tooltip · dropdown-menu · date-picker · stepper-input · progress
      │  ├─ common/ PageHeader · EmptyState · ErrorState · ResponsiveTable · KpiCard · StatusBadge · ConfirmDialog ·
      │  │          FileUploader · FileViewer · QuotaBar · SearchInput · FilterBar · Timeline · AvatarName
      │  ├─ layout/ AppShell · Sidebar · Topbar · BottomNav · ContextBar · ContextSheet · PublicLayout
      │  └─ guards/ RequireAuth · RequirePlatformAdmin · RequirePermission · RequireModule
      └─ features/ auth · platform · tenant · dashboard · clubs · staff · roster · competitions · inventory ·
                   attendance (+ public/) · finance · sports-history (+ offline/) · medical · reports
```

---

## 4. Variables de entorno (`.env.example`, documentado)

```dotenv
# ── General ──
NODE_ENV=development                 # development | test | production
APP_NAME=SClub
LOG_LEVEL=info
TRUST_PROXY=true
API_HOST=0.0.0.0
API_PORT=6010
FRONTEND_PORT=6011
API_PUBLIC_URL=http://localhost:6010 # URL pública de la API (OAuth, QR estático)
WEB_ORIGIN=http://localhost:5173     # URL pública del frontend (redirects)
CORS_ORIGINS=http://localhost:5173   # separados por coma
API_DOCS_ENABLED=true
# ── Base de datos ──
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/sclub
DATABASE_URL_TEST=postgres://USER:PASSWORD@HOST:5432/sclub_test
DB_POOL_MAX=10
RUN_MIGRATIONS_ON_BOOT=0
# ── Auth ──
JWT_ACCESS_SECRET=                   # >= 32 chars
JWT_ACCESS_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
REFRESH_COOKIE_NAME=sclub_rt
COOKIE_DOMAIN=
COOKIE_SECURE=false                  # true en producción
COOKIE_SAMESITE=lax                  # none si front y API en dominios distintos
PASSWORD_MIN_LENGTH=10
# ── Google OAuth ──
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:6010/api/v1/auth/google/callback
OAUTH_STATE_TTL_MINUTES=10
# ── Flujos públicos de atletas ──
PUBLIC_TOKEN_SECRET=                 # >= 32 chars, distinto de JWT_ACCESS_SECRET
PUBLIC_TOKEN_TTL_MINUTES=15
ATTENDANCE_LOCATION_REQUIRED=true
ATTENDANCE_GEOFENCE_RADIUS_METERS=150
ATTENDANCE_LOCATION_ACCURACY_METERS=100
DEVICE_COOKIE_NAME=sclub_device
DEVICE_COOKIE_SECRET=
ATTENDANCE_DEFAULT_TOLERANCE_MINUTES=10
ATTENDANCE_DEFAULT_OPENS_BEFORE_MINUTES=30
ATTENDANCE_AUTO_CLOSE_GRACE_MINUTES=30
ATTENDANCE_GENERATE_DAYS_AHEAD=7
ABSENCE_REQUEST_MAX_DAYS_BACK=7
ABSENCE_REQUEST_MAX_DAYS_AHEAD=30
# ── S3 / MinIO ──
S3_ENDPOINT=http://localhost:9000
S3_PUBLIC_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET=sclub
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_FORCE_PATH_STYLE=true
S3_PRESIGN_TTL_SECONDS=300
UPLOAD_MAX_MB_IMAGE=5
UPLOAD_MAX_MB_DOCUMENT=25
# ── Defaults de tenant ──
DEFAULT_CURRENCY=BOB
DEFAULT_TIMEZONE=America/La_Paz
DEFAULT_LOCALE=es-BO
# ── Jobs / rate limit ──
JOBS_ENABLED=true
RATE_LIMIT_GLOBAL_PER_MIN=300
RATE_LIMIT_AUTH_PER_MIN=10
RATE_LIMIT_PUBLIC_PER_MIN=30
# ── Seed ──
RUN_SEED_ON_DEPLOY=0
SEED_PLATFORM_ADMIN_EMAIL=
SEED_PLATFORM_ADMIN_NAME=
SEED_PLATFORM_ADMIN_PASSWORD=        # opcional (vacío => solo Google)
SEED_DEMO_DATA=0
# ── Infra local (docker-compose.local.yml, profile infra) ──
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=sclub
POSTGRES_PORT=5432
MINIO_ROOT_USER=
MINIO_ROOT_PASSWORD=
MINIO_API_PORT=9000
MINIO_CONSOLE_PORT=9001
MINIO_API_CORS_ALLOW_ORIGIN=http://localhost:5173
DOCKER_NETWORK=red-desarrollo
# ── Frontend (build-time, prefijo VITE_) ──
VITE_API_BASE_URL=http://localhost:6010
VITE_APP_NAME=SClub
VITE_LIVE_POLL_MS=3000
```

`deploy.env.example` (gitignored como `deploy.env`): `DOCKER_USER`, `IMAGE_BACKEND=backend-sclub`, `IMAGE_FRONTEND=frontend-sclub`, `SERVER_USER`, `SERVER_IP`, `SERVER_PATH`, `API_PROD_URL`.

---

## 5. Modelo de datos (Drizzle ORM — PostgreSQL)

> Convenciones: PK `uuid` (`gen_random_uuid()`), `timestamptz` en UTC, `tenant_id` en toda tabla de negocio, `ON DELETE RESTRICT` por defecto (lo histórico se archiva o se anula, no se borra), `CASCADE` solo en hijas puras. Las restricciones EXCLUDE van en migraciones `--custom` (§5.13). Imports estándar en cada archivo: `import { sql } from 'drizzle-orm'` y los builders de `drizzle-orm/pg-core` (`pgTable, uuid, varchar, text, boolean, integer, smallint, bigint, char, date, time, numeric, jsonb, primaryKey, index, uniqueIndex, unique, check`).

### 5.1 `_shared.ts`

```ts
import { char, customType, numeric, timestamp, uuid } from 'drizzle-orm/pg-core';

export const citext = customType<{ data: string }>({ dataType: () => 'citext' });
export const pk = () => uuid('id').primaryKey().defaultRandom();
export const tstz = (name: string) => timestamp(name, { withTimezone: true });
export const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
export const period = (name: string) => char(name, { length: 7 }); // 'YYYY-MM'
export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
};
```

### 5.2 `enums.ts`

```ts
import { pgEnum } from 'drizzle-orm/pg-core';

export const tenantStatusEnum = pgEnum('tenant_status', ['active', 'suspended', 'archived']);
export const tenantRoleEnum = pgEnum('tenant_role', ['owner', 'admin', 'member']);
export const oauthPurposeEnum = pgEnum('oauth_purpose', ['staff_login', 'attendance_checkin', 'absence_request']);
export const auditActorTypeEnum = pgEnum('audit_actor_type', ['user', 'athlete', 'system']);
export const filePurposeEnum = pgEnum('file_purpose', ['club_logo', 'opponent_logo', 'athlete_photo', 'staff_photo',
  'absence_attachment', 'medical_document', 'finance_attachment', 'sponsorship_contract', 'other']);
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
export const paymentMethodEnum = pgEnum('payment_method', ['cash', 'bank_transfer', 'qr', 'card', 'other']);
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
```

### 5.3 `platform.ts` (Fase 1)

```ts
export const users = pgTable('users', {
  id: pk(),
  email: citext('email').notNull(),
  fullName: varchar('full_name', { length: 160 }).notNull(),
  passwordHash: text('password_hash'),                         // null => solo Google
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  googleSub: varchar('google_sub', { length: 64 }),
  avatarUrl: text('avatar_url'),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: tstz('last_login_at'),
  ...timestamps,
}, (t) => [
  uniqueIndex('users_email_uq').on(t.email),
  uniqueIndex('users_google_sub_uq').on(t.googleSub).where(sql`${t.googleSub} is not null`),
]);

export const refreshTokens = pgTable('refresh_tokens', {
  id: pk(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  familyId: uuid('family_id').notNull(),
  tokenHash: char('token_hash', { length: 64 }).notNull(),     // sha256 hex del token opaco
  expiresAt: tstz('expires_at').notNull(),
  revokedAt: tstz('revoked_at'),
  replacedById: uuid('replaced_by_id'),
  userAgent: text('user_agent'),
  ip: varchar('ip', { length: 45 }),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash),
  index('refresh_tokens_user_idx').on(t.userId),
  index('refresh_tokens_family_idx').on(t.familyId),
]);

export const oauthStates = pgTable('oauth_states', {
  id: pk(),                                                    // = parámetro state
  purpose: oauthPurposeEnum('purpose').notNull(),
  nonce: varchar('nonce', { length: 64 }).notNull(),
  codeVerifier: varchar('code_verifier', { length: 128 }).notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}), // returnTo | sessionId+scanAt+deviceHash | clubId
  expiresAt: tstz('expires_at').notNull(),
  consumedAt: tstz('consumed_at'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('oauth_states_expires_idx').on(t.expiresAt)]);
```

### 5.4 `tenancy.ts` y `audit.ts` (Fase 1)

```ts
export const tenants = pgTable('tenants', {
  id: pk(),
  name: varchar('name', { length: 160 }).notNull(),
  slug: varchar('slug', { length: 80 }).notNull(),
  status: tenantStatusEnum('status').notNull().default('active'),
  maxClubs: integer('max_clubs').notNull(),
  maxModulesPerClub: integer('max_modules_per_club').notNull(),
  currency: char('currency', { length: 3 }).notNull(),         // default desde env en el servicio
  timezone: varchar('timezone', { length: 64 }).notNull(),
  locale: varchar('locale', { length: 10 }).notNull(),
  contactEmail: citext('contact_email'),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  uniqueIndex('tenants_slug_uq').on(t.slug),
  check('tenants_max_clubs_chk', sql`${t.maxClubs} >= 1`),
  check('tenants_max_modules_chk', sql`${t.maxModulesPerClub} between 0 and 3`),
  check('tenants_slug_chk', sql`${t.slug} ~ '^[a-z0-9-]{3,80}$'`),
]);

export const tenantMemberships = pgTable('tenant_memberships', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: tenantRoleEnum('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  uniqueIndex('tenant_memberships_uq').on(t.tenantId, t.userId),
  index('tenant_memberships_user_idx').on(t.userId),
]);

export const auditLogs = pgTable('audit_logs', {
  id: pk(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id'),                                     // sin FK: el log sobrevive
  actorType: auditActorTypeEnum('actor_type').notNull(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorAthleteId: uuid('actor_athlete_id'),
  action: varchar('action', { length: 60 }).notNull(),         // 'club.module.enable', 'medical.summary.read', ...
  entityType: varchar('entity_type', { length: 60 }).notNull(),
  entityId: uuid('entity_id'),
  before: jsonb('before'),
  after: jsonb('after'),
  ip: varchar('ip', { length: 45 }),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  index('audit_tenant_created_idx').on(t.tenantId, t.createdAt),
  index('audit_entity_idx').on(t.entityType, t.entityId),
]);
```

### 5.5 `files.ts` (Fase 2)

```ts
export const files = pgTable('files', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').references(() => clubs.id, { onDelete: 'restrict' }),
  purpose: filePurposeEnum('purpose').notNull(),
  bucket: varchar('bucket', { length: 63 }).notNull(),
  objectKey: text('object_key').notNull(),
  originalName: varchar('original_name', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
  status: fileStatusEnum('status').notNull().default('pending'),
  uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  uploadedByAthleteId: uuid('uploaded_by_athlete_id'),         // flujo público
  confirmedAt: tstz('confirmed_at'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('files_object_key_uq').on(t.objectKey),
  index('files_tenant_purpose_idx').on(t.tenantId, t.purpose),
  check('files_size_chk', sql`${t.sizeBytes} > 0`),
]);
```

### 5.6 `clubs.ts` (Fase 2)

```ts
export const disciplines = pgTable('disciplines', {
  id: pk(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }), // null = catálogo global
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  periods: jsonb('periods').$type<{ code: string; label: string; minutes: number | null }[]>().notNull(),
  playersOnField: smallint('players_on_field').notNull(),
  maxCallups: smallint('max_callups').notNull(),
  maxSubstitutions: smallint('max_substitutions'),             // null = ilimitadas
  tracksMinutes: boolean('tracks_minutes').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  unique('disciplines_scope_code_uq').on(t.tenantId, t.code).nullsNotDistinct(),
  check('disciplines_players_chk', sql`${t.playersOnField} > 0 and ${t.maxCallups} >= ${t.playersOnField}`),
]);

export const disciplinePositions = pgTable('discipline_positions', {
  id: pk(),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 20 }).notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  line: varchar('line', { length: 20 }),                       // GK | DEF | MID | FWD ...
  sortOrder: smallint('sort_order').notNull().default(0),
}, (t) => [uniqueIndex('discipline_positions_uq').on(t.disciplineId, t.code)]);

export const disciplineEventTypes = pgTable('discipline_event_types', {
  id: pk(),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  statKey: varchar('stat_key', { length: 40 }).notNull(),      // goal | own_goal | yellow_card | red_card | substitution | point_2 | ace | block ...
  relatedRole: varchar('related_role', { length: 20 }),        // 'assist' | 'sub_in' | null
  removesPlayer: boolean('removes_player').notNull().default(false),
  icon: varchar('icon', { length: 40 }),
  sortOrder: smallint('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [uniqueIndex('discipline_event_types_uq').on(t.disciplineId, t.code)]);

export const disciplineFormations = pgTable('discipline_formations', {
  id: pk(),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 20 }).notNull(),
  slots: jsonb('slots').$type<{ index: number; positionCode: string; x: number; y: number }[]>().notNull(),
}, (t) => [uniqueIndex('discipline_formations_uq').on(t.disciplineId, t.name)]);

export const clubs = pgTable('clubs', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  shortName: varchar('short_name', { length: 30 }),
  slug: varchar('slug', { length: 80 }).notNull(),
  logoFileId: uuid('logo_file_id').references(() => files.id, { onDelete: 'set null' }),
  primaryColor: char('primary_color', { length: 7 }),
  secondaryColor: char('secondary_color', { length: 7 }),
  city: varchar('city', { length: 80 }),
  foundedOn: date('founded_on'),
  status: clubStatusEnum('status').notNull().default('active'),
  archivedAt: tstz('archived_at'),
  ...timestamps,
}, (t) => [
  uniqueIndex('clubs_tenant_slug_uq').on(t.tenantId, t.slug),
  index('clubs_tenant_status_idx').on(t.tenantId, t.status),
  check('clubs_colors_chk', sql`(${t.primaryColor} is null or ${t.primaryColor} ~ '^#[0-9A-Fa-f]{6}$') and (${t.secondaryColor} is null or ${t.secondaryColor} ~ '^#[0-9A-Fa-f]{6}$')`),
]);

export const clubModules = pgTable('club_modules', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'cascade' }),
  module: moduleCodeEnum('module').notNull(),
  enabledAt: tstz('enabled_at').notNull().defaultNow(),
  enabledBy: uuid('enabled_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [primaryKey({ columns: [t.clubId, t.module] })]);

export const divisions = pgTable('divisions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  branch: branchEnum('branch').notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  kind: divisionKindEnum('kind').notNull(),
  categoryCode: varchar('category_code', { length: 20 }),
  birthYearFrom: smallint('birth_year_from'),
  birthYearTo: smallint('birth_year_to'),
  sortOrder: smallint('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  uniqueIndex('divisions_club_branch_name_uq').on(t.clubId, t.branch, t.name),
  index('divisions_club_idx').on(t.clubId),
  check('divisions_birth_years_chk', sql`${t.birthYearFrom} is null or ${t.birthYearTo} is null or ${t.birthYearFrom} <= ${t.birthYearTo}`),
]);

export const venues = pgTable('venues', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  address: text('address'),
  latitude: numeric('latitude', { precision: 9, scale: 6 }),
  longitude: numeric('longitude', { precision: 9, scale: 6 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [uniqueIndex('venues_club_name_uq').on(t.clubId, t.name)]);
```

### 5.7 `people.ts` (staff: Fase 2 · atletas: Fase 3)

```ts
export const staffRoles = pgTable('staff_roles', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  permissions: text('permissions').array().notNull().default(sql`'{}'::text[]`),
  isSystem: boolean('is_system').notNull().default(false),
  ...timestamps,
}, (t) => [uniqueIndex('staff_roles_tenant_code_uq').on(t.tenantId, t.code)]);

export const staffMembers = pgTable('staff_members', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  firstName: varchar('first_name', { length: 80 }).notNull(),
  lastName: varchar('last_name', { length: 80 }).notNull(),
  documentNumber: varchar('document_number', { length: 40 }),
  email: citext('email').notNull(),
  phone: varchar('phone', { length: 30 }),
  photoFileId: uuid('photo_file_id').references(() => files.id, { onDelete: 'set null' }),
  licenseInfo: text('license_info'),
  isClubAdmin: boolean('is_club_admin').notNull().default(false),
  status: personStatusEnum('status').notNull().default('active'),
  ...timestamps,
}, (t) => [
  uniqueIndex('staff_members_club_email_uq').on(t.clubId, t.email),
  index('staff_members_user_idx').on(t.userId),
  index('staff_members_tenant_email_idx').on(t.tenantId, t.email),
]);

export const staffAssignments = pgTable('staff_assignments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  staffMemberId: uuid('staff_member_id').notNull().references(() => staffMembers.id, { onDelete: 'cascade' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  staffRoleId: uuid('staff_role_id').notNull().references(() => staffRoles.id, { onDelete: 'restrict' }),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on'),
  isHead: boolean('is_head').notNull().default(false),
  ...timestamps,
}, (t) => [
  uniqueIndex('staff_assignments_active_uq').on(t.staffMemberId, t.divisionId, t.staffRoleId).where(sql`${t.endsOn} is null`),
  index('staff_assignments_division_idx').on(t.divisionId),
  check('staff_assignments_dates_chk', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
]);

export const athletes = pgTable('athletes', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  firstName: varchar('first_name', { length: 80 }).notNull(),
  lastName: varchar('last_name', { length: 80 }).notNull(),
  documentType: varchar('document_type', { length: 20 }).notNull(),
  documentNumber: varchar('document_number', { length: 40 }).notNull(),
  birthDate: date('birth_date').notNull(),
  sex: sexEnum('sex').notNull(),
  nationality: varchar('nationality', { length: 60 }),
  email: citext('email'),                                      // cuenta Google (QR / justificaciones)
  phone: varchar('phone', { length: 30 }),
  address: text('address'),
  photoFileId: uuid('photo_file_id').references(() => files.id, { onDelete: 'set null' }),
  dominantSide: dominantSideEnum('dominant_side'),
  baseHeightCm: numeric('base_height_cm', { precision: 5, scale: 1 }),
  baseWeightKg: numeric('base_weight_kg', { precision: 5, scale: 2 }),
  status: athleteStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  uniqueIndex('athletes_tenant_document_uq').on(t.tenantId, t.documentType, t.documentNumber),
  uniqueIndex('athletes_tenant_email_uq').on(t.tenantId, t.email).where(sql`${t.email} is not null`),
  index('athletes_tenant_name_idx').on(t.tenantId, t.lastName, t.firstName),
]);

export const athleteGuardians = pgTable('athlete_guardians', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  fullName: varchar('full_name', { length: 160 }).notNull(),
  relationship: varchar('relationship', { length: 40 }).notNull(),
  phone: varchar('phone', { length: 30 }).notNull(),
  email: citext('email'),
  documentNumber: varchar('document_number', { length: 40 }),
  isPrimary: boolean('is_primary').notNull().default(false),
  ...timestamps,
}, (t) => [
  index('athlete_guardians_athlete_idx').on(t.athleteId),
  uniqueIndex('athlete_guardians_primary_uq').on(t.athleteId).where(sql`${t.isPrimary}`),
]);

export const rosterEntries = pgTable('roster_entries', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  jerseyNumber: smallint('jersey_number'),
  positionId: uuid('position_id').references(() => disciplinePositions.id, { onDelete: 'set null' }),
  joinedOn: date('joined_on').notNull(),
  leftOn: date('left_on'),
  status: rosterStatusEnum('status').notNull().default('active'),
  isBillingPrimary: boolean('is_billing_primary').notNull().default(false),
  isGuest: boolean('is_guest').notNull().default(false),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  uniqueIndex('roster_active_uq').on(t.divisionId, t.athleteId).where(sql`${t.leftOn} is null`),
  uniqueIndex('roster_jersey_uq').on(t.divisionId, t.jerseyNumber).where(sql`${t.leftOn} is null and ${t.jerseyNumber} is not null`),
  uniqueIndex('roster_billing_primary_uq').on(t.clubId, t.athleteId).where(sql`${t.isBillingPrimary} and ${t.leftOn} is null`),
  index('roster_athlete_idx').on(t.athleteId),
  index('roster_club_division_idx').on(t.clubId, t.divisionId),
  check('roster_dates_chk', sql`${t.leftOn} is null or ${t.leftOn} >= ${t.joinedOn}`),
  check('roster_jersey_chk', sql`${t.jerseyNumber} is null or ${t.jerseyNumber} between 0 and 999`),
]);
```

### 5.8 `competitions.ts` (Fase 3)

```ts
export const seasons = pgTable('seasons', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 60 }).notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on').notNull(),
  status: seasonStatusEnum('status').notNull().default('planned'),
  closedAt: tstz('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  uniqueIndex('seasons_club_name_uq').on(t.clubId, t.name),
  check('seasons_dates_chk', sql`${t.endsOn} >= ${t.startsOn}`),
]);

export const opponents = pgTable('opponents', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  shortName: varchar('short_name', { length: 30 }),
  logoFileId: uuid('logo_file_id').references(() => files.id, { onDelete: 'set null' }),
  city: varchar('city', { length: 80 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [uniqueIndex('opponents_club_name_uq').on(t.clubId, t.name)]);

export const competitions = pgTable('competitions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  organizer: varchar('organizer', { length: 120 }),
  format: competitionFormatEnum('format').notNull(),
  pointsWin: smallint('points_win').notNull().default(3),
  pointsDraw: smallint('points_draw').notNull().default(1),
  pointsLoss: smallint('points_loss').notNull().default(0),
  tiebreakers: text('tiebreakers').array().notNull().default(sql`'{points,goal_diff,goals_for,head_to_head}'::text[]`),
  status: competitionStatusEnum('status').notNull().default('planned'),
  ...timestamps,
}, (t) => [
  uniqueIndex('competitions_season_division_name_uq').on(t.seasonId, t.divisionId, t.name),
  index('competitions_club_season_idx').on(t.clubId, t.seasonId),
]);

export const competitionStages = pgTable('competition_stages', {
  id: pk(),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 60 }).notNull(),
  type: stageTypeEnum('type').notNull(),
  sequence: smallint('sequence').notNull(),
  legs: smallint('legs').notNull().default(1),
  advanceCount: smallint('advance_count'),
}, (t) => [
  uniqueIndex('competition_stages_seq_uq').on(t.competitionId, t.sequence),
  check('competition_stages_legs_chk', sql`${t.legs} in (1, 2)`),
]);

export const competitionTeams = pgTable('competition_teams', {
  id: pk(),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'cascade' }),
  isOwnClub: boolean('is_own_club').notNull().default(false),
  opponentId: uuid('opponent_id').references(() => opponents.id, { onDelete: 'restrict' }),
}, (t) => [
  uniqueIndex('competition_teams_opponent_uq').on(t.competitionId, t.opponentId).where(sql`${t.opponentId} is not null`),
  uniqueIndex('competition_teams_own_uq').on(t.competitionId).where(sql`${t.isOwnClub}`),
  check('competition_teams_kind_chk', sql`(${t.isOwnClub} and ${t.opponentId} is null) or (not ${t.isOwnClub} and ${t.opponentId} is not null)`),
]);

export const stageTeamGroups = pgTable('stage_team_groups', {
  stageId: uuid('stage_id').notNull().references(() => competitionStages.id, { onDelete: 'cascade' }),
  teamId: uuid('team_id').notNull().references(() => competitionTeams.id, { onDelete: 'cascade' }),
  groupName: varchar('group_name', { length: 10 }),
  seed: smallint('seed'),
}, (t) => [primaryKey({ columns: [t.stageId, t.teamId] })]);

export const matches = pgTable('matches', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'restrict' }),
  stageId: uuid('stage_id').references(() => competitionStages.id, { onDelete: 'restrict' }),
  roundLabel: varchar('round_label', { length: 40 }),
  matchday: smallint('matchday'),
  homeTeamId: uuid('home_team_id').notNull().references(() => competitionTeams.id, { onDelete: 'restrict' }),
  awayTeamId: uuid('away_team_id').notNull().references(() => competitionTeams.id, { onDelete: 'restrict' }),
  isOwnMatch: boolean('is_own_match').notNull(),
  venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  venueText: varchar('venue_text', { length: 160 }),
  scheduledAt: tstz('scheduled_at'),
  durationMinutes: smallint('duration_minutes'),
  status: matchStatusEnum('status').notNull().default('scheduled'),
  homeScore: smallint('home_score'),
  awayScore: smallint('away_score'),
  homePenalties: smallint('home_penalties'),
  awayPenalties: smallint('away_penalties'),
  tieKey: varchar('tie_key', { length: 40 }),
  leg: smallint('leg'),
  bracketPosition: smallint('bracket_position'),
  formation: varchar('formation', { length: 20 }),
  notes: text('notes'),
  finishedAt: tstz('finished_at'),
  ...timestamps,
}, (t) => [
  index('matches_club_scheduled_idx').on(t.clubId, t.scheduledAt),
  index('matches_competition_idx').on(t.competitionId),
  index('matches_division_season_idx').on(t.divisionId, t.seasonId),
  check('matches_teams_chk', sql`${t.homeTeamId} <> ${t.awayTeamId}`),
  check('matches_scores_chk', sql`coalesce(${t.homeScore},0) >= 0 and coalesce(${t.awayScore},0) >= 0`),
  check('matches_finished_chk', sql`${t.status} <> 'finished' or (${t.homeScore} is not null and ${t.awayScore} is not null)`),
]);
```

### 5.9 `inventory.ts` (Fase 4)

```ts
export const inventoryCategories = pgTable('inventory_categories', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 80 }).notNull(),
  kind: inventoryKindEnum('kind').notNull(),
}, (t) => [uniqueIndex('inventory_categories_uq').on(t.clubId, t.kind, t.name)]);

export const inventoryItems = pgTable('inventory_items', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  categoryId: uuid('category_id').notNull().references(() => inventoryCategories.id, { onDelete: 'restrict' }),
  sku: varchar('sku', { length: 40 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description'),
  kind: inventoryKindEnum('kind').notNull(),
  unit: varchar('unit', { length: 20 }).notNull(),
  size: varchar('size', { length: 10 }),
  color: varchar('color', { length: 30 }),
  apparelVariant: apparelVariantEnum('apparel_variant'),
  minStock: integer('min_stock').notNull().default(0),
  qtyAvailable: integer('qty_available').notNull().default(0),
  qtyOnLoan: integer('qty_on_loan').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  uniqueIndex('inventory_items_club_sku_uq').on(t.clubId, t.sku),
  index('inventory_items_club_kind_idx').on(t.clubId, t.kind),
  check('inventory_items_qty_chk', sql`${t.qtyAvailable} >= 0 and ${t.qtyOnLoan} >= 0 and ${t.minStock} >= 0`),
  check('inventory_items_variant_chk', sql`${t.apparelVariant} is null or ${t.kind} = 'apparel'`),
]);

export const inventoryLots = pgTable('inventory_lots', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  quantity: integer('quantity').notNull(),
  unitCost: money('unit_cost'),
  supplier: varchar('supplier', { length: 120 }),
  documentRef: varchar('document_ref', { length: 60 }),
  receivedOn: date('received_on').notNull(),
  // financeTransactionId uuid -> finance_transactions: se agrega en la migración de la Fase 6
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('inventory_lots_item_idx').on(t.itemId), check('inventory_lots_qty_chk', sql`${t.quantity} > 0`)]);

export const inventoryLoans = pgTable('inventory_loans', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  recipientType: recipientTypeEnum('recipient_type').notNull(),
  recipientStaffId: uuid('recipient_staff_id').references(() => staffMembers.id, { onDelete: 'restrict' }),
  recipientAthleteId: uuid('recipient_athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  recipientName: varchar('recipient_name', { length: 160 }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  quantity: integer('quantity').notNull(),
  quantityReturned: integer('quantity_returned').notNull().default(0),
  quantityLost: integer('quantity_lost').notNull().default(0),
  dueOn: date('due_on'),
  status: loanStatusEnum('status').notNull().default('open'),
  closedAt: tstz('closed_at'),
  ...timestamps,
}, (t) => [
  index('inventory_loans_club_status_idx').on(t.clubId, t.status),
  index('inventory_loans_due_idx').on(t.dueOn).where(sql`${t.status} in ('open','partially_returned')`),
  check('inventory_loans_qty_chk', sql`${t.quantity} > 0 and ${t.quantityReturned} >= 0 and ${t.quantityLost} >= 0 and ${t.quantityReturned} + ${t.quantityLost} <= ${t.quantity}`),
  check('inventory_loans_recipient_chk', sql`(${t.recipientType} = 'staff' and ${t.recipientStaffId} is not null) or (${t.recipientType} = 'athlete' and ${t.recipientAthleteId} is not null) or (${t.recipientType} = 'other' and ${t.recipientName} is not null)`),
]);

export const inventoryMovements = pgTable('inventory_movements', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  type: inventoryMovementTypeEnum('type').notNull(),
  quantity: integer('quantity').notNull(),
  lotId: uuid('lot_id').references(() => inventoryLots.id, { onDelete: 'restrict' }),
  loanId: uuid('loan_id').references(() => inventoryLoans.id, { onDelete: 'restrict' }),
  recipientType: recipientTypeEnum('recipient_type'),
  recipientStaffId: uuid('recipient_staff_id').references(() => staffMembers.id, { onDelete: 'restrict' }),
  recipientAthleteId: uuid('recipient_athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  recipientName: varchar('recipient_name', { length: 160 }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  reason: text('reason'),
  batchId: uuid('batch_id'),
  performedBy: uuid('performed_by').references(() => users.id, { onDelete: 'set null' }),
  performedAt: tstz('performed_at').notNull().defaultNow(),
}, (t) => [
  index('inventory_movements_item_idx').on(t.itemId, t.performedAt),
  index('inventory_movements_club_type_idx').on(t.clubId, t.type),
  index('inventory_movements_athlete_idx').on(t.recipientAthleteId),
  index('inventory_movements_staff_idx').on(t.recipientStaffId),
  check('inventory_movements_qty_chk', sql`${t.quantity} > 0`),
  check('inventory_movements_reason_chk', sql`${t.type} not in ('write_off','adjustment_in','adjustment_out','loan_lost') or ${t.reason} is not null`),
]);
```

### 5.10 `attendance.ts` (Fase 5)

```ts
export const attendanceSchedules = pgTable('attendance_schedules', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  title: varchar('title', { length: 120 }).notNull(),
  eventType: attendanceEventTypeEnum('event_type').notNull(),
  venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  weekdays: smallint('weekdays').array().notNull(),           // ISO 1=lunes..7=domingo
  startTime: time('start_time').notNull(),
  endTime: time('end_time').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  toleranceMinutes: smallint('tolerance_minutes').notNull(),
  opensMinutesBefore: smallint('opens_minutes_before').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('attendance_schedules_club_idx').on(t.clubId),
  check('attendance_schedules_time_chk', sql`${t.endTime} > ${t.startTime}`),
  check('attendance_schedules_weekdays_chk', sql`cardinality(${t.weekdays}) > 0 and ${t.weekdays} <@ '{1,2,3,4,5,6,7}'::smallint[]`),
  check('attendance_schedules_tol_chk', sql`${t.toleranceMinutes} >= 0 and ${t.opensMinutesBefore} >= 0`),
]);

export const attendanceScheduleDivisions = pgTable('attendance_schedule_divisions', {
  scheduleId: uuid('schedule_id').notNull().references(() => attendanceSchedules.id, { onDelete: 'cascade' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.scheduleId, t.divisionId] })]);

export const attendanceSessions = pgTable('attendance_sessions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  scheduleId: uuid('schedule_id').references(() => attendanceSchedules.id, { onDelete: 'set null' }),
  matchId: uuid('match_id').references(() => matches.id, { onDelete: 'set null' }),
  title: varchar('title', { length: 120 }).notNull(),
  eventType: attendanceEventTypeEnum('event_type').notNull(),
  venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  scheduledStart: tstz('scheduled_start').notNull(),
  scheduledEnd: tstz('scheduled_end').notNull(),
  toleranceMinutes: smallint('tolerance_minutes').notNull(),
  checkinOpensAt: tstz('checkin_opens_at').notNull(),
  checkinClosesAt: tstz('checkin_closes_at').notNull(),
  status: attendanceSessionStatusEnum('status').notNull().default('scheduled'),
  geofenceRadiusMeters: smallint('geofence_radius_meters'),     // null => ATTENDANCE_GEOFENCE_RADIUS_METERS
  locationRequired: boolean('location_required').notNull().default(true),
  openedAt: tstz('opened_at'),
  openedBy: uuid('opened_by').references(() => users.id, { onDelete: 'set null' }),
  closedAt: tstz('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }), // null + closedAt => automático
  cancelReason: text('cancel_reason'),
  ...timestamps,
}, (t) => [
  uniqueIndex('attendance_sessions_schedule_start_uq').on(t.scheduleId, t.scheduledStart).where(sql`${t.scheduleId} is not null`),
  index('attendance_sessions_club_start_idx').on(t.clubId, t.scheduledStart),
  index('attendance_sessions_status_idx').on(t.status, t.checkinClosesAt),
  check('attendance_sessions_range_chk', sql`${t.scheduledEnd} > ${t.scheduledStart} and ${t.checkinClosesAt} >= ${t.checkinOpensAt}`),
]);

export const attendanceSessionDivisions = pgTable('attendance_session_divisions', {
  sessionId: uuid('session_id').notNull().references(() => attendanceSessions.id, { onDelete: 'cascade' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.sessionId, t.divisionId] }), index('asd_division_idx').on(t.divisionId)]);

export const absenceRequests = pgTable('absence_requests', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  sessionId: uuid('session_id').references(() => attendanceSessions.id, { onDelete: 'set null' }), // null => toda la fecha
  requestedDate: date('requested_date').notNull(),
  reason: text('reason').notNull(),
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  googleEmail: citext('google_email').notNull(),
  status: absenceRequestStatusEnum('status').notNull().default('pending'),
  reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: tstz('reviewed_at'),
  reviewNote: text('review_note'),
  submittedAt: tstz('submitted_at').notNull().defaultNow(),
  ...timestamps,
}, (t) => [
  uniqueIndex('absence_requests_session_uq').on(t.athleteId, t.sessionId).where(sql`${t.sessionId} is not null and ${t.status} in ('pending','approved')`),
  uniqueIndex('absence_requests_date_uq').on(t.athleteId, t.requestedDate).where(sql`${t.sessionId} is null and ${t.status} in ('pending','approved')`),
  index('absence_requests_club_status_idx').on(t.clubId, t.status),
  check('absence_requests_reason_chk', sql`length(${t.reason}) between 5 and 1000`),
]);

export const attendanceRecords = pgTable('attendance_records', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  sessionId: uuid('session_id').notNull().references(() => attendanceSessions.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  status: attendanceStatusEnum('status').notNull(),
  source: attendanceSourceEnum('source').notNull(),
  checkedInAt: tstz('checked_in_at'),                          // hora de servidor al escanear
  deviceHash: char('device_hash', { length: 64 }),
  googleEmail: citext('google_email'),
  ip: varchar('ip', { length: 45 }),
  userAgent: text('user_agent'),
  markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
  absenceRequestId: uuid('absence_request_id').references(() => absenceRequests.id, { onDelete: 'set null' }),
  note: text('note'),
  ...timestamps,
}, (t) => [
  uniqueIndex('attendance_records_session_athlete_uq').on(t.sessionId, t.athleteId),
  uniqueIndex('attendance_records_session_device_uq').on(t.sessionId, t.deviceHash).where(sql`${t.deviceHash} is not null`),
  index('attendance_records_athlete_idx').on(t.athleteId),
]);

export const attendanceRecordChanges = pgTable('attendance_record_changes', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  recordId: uuid('record_id').notNull().references(() => attendanceRecords.id, { onDelete: 'cascade' }),
  fromStatus: attendanceStatusEnum('from_status'),
  toStatus: attendanceStatusEnum('to_status').notNull(),
  source: attendanceSourceEnum('source').notNull(),
  changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason'),
  changedAt: tstz('changed_at').notNull().defaultNow(),
}, (t) => [index('attendance_record_changes_record_idx').on(t.recordId)]);
```

### 5.11 `finance.ts` (Fase 6)

```ts
export const financeCategories = pgTable('finance_categories', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  direction: financeDirectionEnum('direction').notNull(),
  code: varchar('code', { length: 40 }).notNull(),
  // income: fees, sponsorship, prize, operating_capital, initial_capital, season_capital, transfer_sale, other_income
  // expense: salaries, equipment, apparel, maintenance, transfer_purchase, other_expense
  name: varchar('name', { length: 80 }).notNull(),
  isSystem: boolean('is_system').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [uniqueIndex('finance_categories_uq').on(t.tenantId, t.direction, t.code)]);

export const financeTransactions = pgTable('finance_transactions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  seasonId: uuid('season_id').references(() => seasons.id, { onDelete: 'set null' }),
  direction: financeDirectionEnum('direction').notNull(),
  categoryId: uuid('category_id').notNull().references(() => financeCategories.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  occurredOn: date('occurred_on').notNull(),
  description: varchar('description', { length: 255 }).notNull(),
  counterparty: varchar('counterparty', { length: 160 }),
  sourceType: financeSourceTypeEnum('source_type').notNull().default('manual'),
  sourceId: uuid('source_id'),
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  voidedAt: tstz('voided_at'),
  voidedBy: uuid('voided_by').references(() => users.id, { onDelete: 'set null' }),
  voidReason: text('void_reason'),
  ...timestamps,
}, (t) => [
  uniqueIndex('finance_tx_source_uq').on(t.sourceType, t.sourceId).where(sql`${t.sourceId} is not null and ${t.voidedAt} is null`),
  index('finance_tx_club_date_idx').on(t.clubId, t.occurredOn),
  index('finance_tx_category_idx').on(t.categoryId),
  check('finance_tx_amount_chk', sql`${t.amount} > 0`),
  check('finance_tx_void_chk', sql`${t.voidedAt} is null or ${t.voidReason} is not null`),
]);

export const feePlans = pgTable('fee_plans', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 80 }).notNull(),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  dueDay: smallint('due_day').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  index('fee_plans_division_idx').on(t.divisionId),
  check('fee_plans_amount_chk', sql`${t.amount} >= 0`),
  check('fee_plans_due_day_chk', sql`${t.dueDay} between 1 and 28`),
  check('fee_plans_dates_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
]); // + EXCLUDE (§5.13)

export const salaryContracts = pgTable('salary_contracts', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  payeeType: payeeTypeEnum('payee_type').notNull(),
  athleteId: uuid('athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  staffMemberId: uuid('staff_member_id').references(() => staffMembers.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  payDay: smallint('pay_day').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  status: contractStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  index('salary_contracts_club_idx').on(t.clubId, t.status),
  check('salary_contracts_payee_chk', sql`(${t.payeeType} = 'athlete' and ${t.athleteId} is not null and ${t.staffMemberId} is null) or (${t.payeeType} = 'staff' and ${t.staffMemberId} is not null and ${t.athleteId} is null)`),
  check('salary_contracts_amount_chk', sql`${t.amount} > 0 and ${t.payDay} between 1 and 28`),
  check('salary_contracts_dates_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
]); // + EXCLUDE (§5.13)

export const athleteFinanceExceptions = pgTable('athlete_finance_exceptions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  type: financeExceptionTypeEnum('type').notNull(),           // UI: Becado | Sueldo | Mixto
  scholarshipPercent: numeric('scholarship_percent', { precision: 5, scale: 2 }),
  exemptFee: boolean('exempt_fee').notNull().default(false),
  salaryContractId: uuid('salary_contract_id').references(() => salaryContracts.id, { onDelete: 'restrict' }),
  reason: text('reason').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('afe_athlete_idx').on(t.athleteId),
  check('afe_percent_chk', sql`${t.scholarshipPercent} is null or (${t.scholarshipPercent} > 0 and ${t.scholarshipPercent} <= 100)`),
  check('afe_type_chk', sql`
    (${t.type} = 'scholarship' and ${t.scholarshipPercent} is not null and ${t.salaryContractId} is null and not ${t.exemptFee})
    or (${t.type} = 'salary' and ${t.salaryContractId} is not null and ${t.scholarshipPercent} is null)
    or (${t.type} = 'mixed' and ${t.salaryContractId} is not null and not ${t.exemptFee})`),
  check('afe_dates_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
]); // + EXCLUDE (§5.13)

export const feeCharges = pgTable('fee_charges', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  feePlanId: uuid('fee_plan_id').notNull().references(() => feePlans.id, { onDelete: 'restrict' }),
  exceptionId: uuid('exception_id').references(() => athleteFinanceExceptions.id, { onDelete: 'set null' }),
  period: period('period').notNull(),
  baseAmount: money('base_amount').notNull(),
  discountAmount: money('discount_amount').notNull().default('0'),
  amountDue: money('amount_due').generatedAlwaysAs(sql`base_amount - discount_amount`),
  amountPaid: money('amount_paid').notNull().default('0'),
  dueDate: date('due_date').notNull(),
  status: chargeStatusEnum('status').notNull().default('pending'),
  waivedReason: text('waived_reason'),
  ...timestamps,
}, (t) => [
  uniqueIndex('fee_charges_club_athlete_period_uq').on(t.clubId, t.athleteId, t.period),
  index('fee_charges_club_period_status_idx').on(t.clubId, t.period, t.status),
  check('fee_charges_period_chk', sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
  check('fee_charges_amounts_chk', sql`${t.baseAmount} >= 0 and ${t.discountAmount} >= 0 and ${t.discountAmount} <= ${t.baseAmount} and ${t.amountPaid} >= 0 and ${t.amountPaid} <= ${t.baseAmount} - ${t.discountAmount}`),
]);

export const feePayments = pgTable('fee_payments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  chargeId: uuid('charge_id').notNull().references(() => feeCharges.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(),
  method: paymentMethodEnum('method').notNull(),
  paidAt: tstz('paid_at').notNull(),
  reference: varchar('reference', { length: 80 }),
  receiptNumber: varchar('receipt_number', { length: 30 }),
  receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
  voidedAt: tstz('voided_at'),
  voidReason: text('void_reason'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  index('fee_payments_charge_idx').on(t.chargeId),
  uniqueIndex('fee_payments_receipt_uq').on(t.tenantId, t.receiptNumber).where(sql`${t.receiptNumber} is not null`),
  check('fee_payments_amount_chk', sql`${t.amount} > 0`),
]);

export const salaryPayables = pgTable('salary_payables', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  contractId: uuid('contract_id').notNull().references(() => salaryContracts.id, { onDelete: 'restrict' }),
  period: period('period').notNull(),
  amountDue: money('amount_due').notNull(),
  amountPaid: money('amount_paid').notNull().default('0'),
  dueDate: date('due_date').notNull(),
  status: chargeStatusEnum('status').notNull().default('pending'),
  ...timestamps,
}, (t) => [
  uniqueIndex('salary_payables_contract_period_uq').on(t.contractId, t.period),
  check('salary_payables_amounts_chk', sql`${t.amountDue} >= 0 and ${t.amountPaid} >= 0 and ${t.amountPaid} <= ${t.amountDue}`),
]);

export const salaryPayments = pgTable('salary_payments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  payableId: uuid('payable_id').notNull().references(() => salaryPayables.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(),
  method: paymentMethodEnum('method').notNull(),
  paidAt: tstz('paid_at').notNull(),
  reference: varchar('reference', { length: 80 }),
  paidBy: uuid('paid_by').references(() => users.id, { onDelete: 'set null' }),
  voidedAt: tstz('voided_at'),
  voidReason: text('void_reason'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('salary_payments_payable_idx').on(t.payableId), check('salary_payments_amount_chk', sql`${t.amount} > 0`)]);

export const sponsorships = pgTable('sponsorships', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  sponsorName: varchar('sponsor_name', { length: 160 }).notNull(),
  description: text('description'),
  amount: money('amount').notNull(),                           // por cuota
  currency: char('currency', { length: 3 }).notNull(),
  recurrence: recurrenceEnum('recurrence').notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on'),
  status: sponsorshipStatusEnum('status').notNull().default('active'),
  contractFileId: uuid('contract_file_id').references(() => files.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('sponsorships_club_idx').on(t.clubId, t.status),
  check('sponsorships_amount_chk', sql`${t.amount} > 0`),
  check('sponsorships_dates_chk', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
]);

export const sponsorshipInstallments = pgTable('sponsorship_installments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  sponsorshipId: uuid('sponsorship_id').notNull().references(() => sponsorships.id, { onDelete: 'cascade' }),
  dueOn: date('due_on').notNull(),
  amount: money('amount').notNull(),
  status: installmentStatusEnum('status').notNull().default('pending'),
  receivedAt: tstz('received_at'),
  ...timestamps,
}, (t) => [uniqueIndex('sponsorship_installments_uq').on(t.sponsorshipId, t.dueOn)]);

export const playerTransfers = pgTable('player_transfers', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  direction: transferDirectionEnum('direction').notNull(),     // in = adquirido (egreso), out = vendido (ingreso)
  counterpartyClub: varchar('counterparty_club', { length: 160 }).notNull(),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  transferDate: date('transfer_date').notNull(),
  contractRef: varchar('contract_ref', { length: 80 }),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [index('player_transfers_club_date_idx').on(t.clubId, t.transferDate), check('player_transfers_amount_chk', sql`${t.amount} >= 0`)]);
// La migración F6 agrega: inventory_lots.finance_transaction_id uuid null references finance_transactions(id).
// Vínculo origen→ledger: finance_transactions(source_type, source_id) con unique parcial.
```

### 5.12 `sports-history.ts` y `medical.ts` (Fase 7)

```ts
export const matchStaff = pgTable('match_staff', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  staffMemberId: uuid('staff_member_id').notNull().references(() => staffMembers.id, { onDelete: 'restrict' }),
  staffRoleId: uuid('staff_role_id').notNull().references(() => staffRoles.id, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.matchId, t.staffMemberId, t.staffRoleId] }), index('match_staff_staff_idx').on(t.staffMemberId)]);

export const matchCallups = pgTable('match_callups', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  jerseyNumber: smallint('jersey_number'),
  positionId: uuid('position_id').references(() => disciplinePositions.id, { onDelete: 'set null' }),
  isStarter: boolean('is_starter').notNull().default(false),
  slotIndex: smallint('slot_index'),
  isCaptain: boolean('is_captain').notNull().default(false),
  isGuest: boolean('is_guest').notNull().default(false),
  minutesOverride: smallint('minutes_override'),
  status: callupStatusEnum('status').notNull().default('called'),
  ...timestamps,
}, (t) => [
  uniqueIndex('match_callups_uq').on(t.matchId, t.athleteId),
  uniqueIndex('match_callups_slot_uq').on(t.matchId, t.slotIndex).where(sql`${t.isStarter}`),
  uniqueIndex('match_callups_jersey_uq').on(t.matchId, t.jerseyNumber).where(sql`${t.jerseyNumber} is not null and ${t.status} = 'called'`),
  uniqueIndex('match_callups_captain_uq').on(t.matchId).where(sql`${t.isCaptain}`),
  check('match_callups_starter_chk', sql`not ${t.isStarter} or ${t.slotIndex} is not null`),
]);

export const matchEvents = pgTable('match_events', {
  id: uuid('id').primaryKey(),                                 // generado por el cliente (idempotencia/offline)
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  eventTypeId: uuid('event_type_id').notNull().references(() => disciplineEventTypes.id, { onDelete: 'restrict' }),
  period: varchar('period', { length: 10 }).notNull(),
  minute: smallint('minute').notNull(),
  addedMinute: smallint('added_minute'),
  teamSide: teamSideEnum('team_side').notNull(),
  athleteId: uuid('athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  relatedAthleteId: uuid('related_athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  notes: varchar('notes', { length: 255 }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
  deletedAt: tstz('deleted_at'),
}, (t) => [
  index('match_events_match_idx').on(t.matchId, t.minute),
  check('match_events_minute_chk', sql`${t.minute} >= 0 and coalesce(${t.addedMinute},0) >= 0`),
  check('match_events_own_athlete_chk', sql`${t.teamSide} = 'own' or (${t.athleteId} is null and ${t.relatedAthleteId} is null)`),
]);

export const athleteMatchStats = pgTable('athlete_match_stats', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull(),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'restrict' }),
  started: boolean('started').notNull(),
  minutesPlayed: smallint('minutes_played').notNull().default(0),
  stats: jsonb('stats').$type<Record<string, number>>().notNull().default({}),
  computedAt: tstz('computed_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.matchId, t.athleteId] }),
  index('ams_athlete_season_idx').on(t.athleteId, t.seasonId),
  index('ams_season_division_idx').on(t.seasonId, t.divisionId),
]);

export const seasonSnapshots = pgTable('season_snapshots', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  subjectType: snapshotSubjectEnum('subject_type').notNull(),
  subjectId: uuid('subject_id').notNull(),
  data: jsonb('data').notNull(),
  generatedAt: tstz('generated_at').notNull().defaultNow(),
  generatedBy: uuid('generated_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [uniqueIndex('season_snapshots_uq').on(t.seasonId, t.subjectType, t.subjectId)]);

// medical.ts
export const medicalProfiles = pgTable('medical_profiles', {
  athleteId: uuid('athlete_id').primaryKey().references(() => athletes.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  bloodType: varchar('blood_type', { length: 5 }),
  allergies: text('allergies'),
  chronicConditions: text('chronic_conditions'),
  currentMedications: text('current_medications'),
  surgeries: text('surgeries'),
  familyHistory: text('family_history'),
  insuranceInfo: text('insurance_info'),
  emergencyContact: text('emergency_contact'),
  notes: text('notes'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const medicalConditions = pgTable('medical_conditions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 160 }).notNull(),
  diagnosedOn: date('diagnosed_on').notNull(),
  resolvedOn: date('resolved_on'),
  status: conditionStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('medical_conditions_athlete_idx').on(t.athleteId),
  check('medical_conditions_dates_chk', sql`${t.resolvedOn} is null or ${t.resolvedOn} >= ${t.diagnosedOn}`),
]);

export const injuries = pgTable('injuries', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  occurredOn: date('occurred_on').notNull(),
  context: injuryContextEnum('context').notNull(),
  matchId: uuid('match_id').references(() => matches.id, { onDelete: 'set null' }),
  bodyPart: varchar('body_part', { length: 60 }).notNull(),
  side: varchar('side', { length: 10 }),
  injuryType: varchar('injury_type', { length: 80 }).notNull(),
  diagnosis: text('diagnosis'),
  severity: injurySeverityEnum('severity').notNull(),
  estimatedDaysOut: smallint('estimated_days_out'),
  expectedReturnOn: date('expected_return_on'),
  clearedOn: date('cleared_on'),                               // alta médica
  status: injuryStatusEnum('status').notNull().default('active'),
  reportedBy: uuid('reported_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('injuries_athlete_idx').on(t.athleteId, t.occurredOn),
  index('injuries_active_idx').on(t.tenantId, t.status).where(sql`${t.status} <> 'cleared'`),
  check('injuries_dates_chk', sql`${t.clearedOn} is null or ${t.clearedOn} >= ${t.occurredOn}`),
  check('injuries_cleared_chk', sql`(${t.status} = 'cleared') = (${t.clearedOn} is not null)`),
]);

export const medicalTreatments = pgTable('medical_treatments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  injuryId: uuid('injury_id').references(() => injuries.id, { onDelete: 'cascade' }),
  conditionId: uuid('condition_id').references(() => medicalConditions.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  startOn: date('start_on').notNull(),
  endOn: date('end_on'),
  professionalStaffId: uuid('professional_staff_id').references(() => staffMembers.id, { onDelete: 'set null' }),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  index('medical_treatments_athlete_idx').on(t.athleteId),
  check('medical_treatments_target_chk', sql`num_nonnulls(${t.injuryId}, ${t.conditionId}) = 1`),
  check('medical_treatments_dates_chk', sql`${t.endOn} is null or ${t.endOn} >= ${t.startOn}`),
]);

export const medicalDocuments = pgTable('medical_documents', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  injuryId: uuid('injury_id').references(() => injuries.id, { onDelete: 'set null' }),
  conditionId: uuid('condition_id').references(() => medicalConditions.id, { onDelete: 'set null' }),
  fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
  type: medicalDocTypeEnum('type').notNull(),
  title: varchar('title', { length: 160 }).notNull(),
  studyDate: date('study_date').notNull(),
  uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('medical_documents_athlete_idx').on(t.athleteId, t.studyDate), uniqueIndex('medical_documents_file_uq').on(t.fileId)]);

export const anthropometricRecords = pgTable('anthropometric_records', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  measuredOn: date('measured_on').notNull(),
  heightCm: numeric('height_cm', { precision: 5, scale: 1 }).notNull(),
  weightKg: numeric('weight_kg', { precision: 5, scale: 2 }).notNull(),
  bmi: numeric('bmi', { precision: 5, scale: 2 }).generatedAlwaysAs(sql`round(weight_kg / ((height_cm / 100.0) * (height_cm / 100.0)), 2)`),
  bodyFatPct: numeric('body_fat_pct', { precision: 4, scale: 1 }),
  muscleMassKg: numeric('muscle_mass_kg', { precision: 5, scale: 2 }),
  notes: text('notes'),
  measuredBy: uuid('measured_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('anthropometric_athlete_date_uq').on(t.athleteId, t.measuredOn),
  check('anthropometric_ranges_chk', sql`${t.heightCm} between 50 and 250 and ${t.weightKg} between 10 and 250 and (${t.bodyFatPct} is null or ${t.bodyFatPct} between 1 and 70)`),
]);
```

### 5.13 Restricciones en migraciones custom (`drizzle-kit generate --custom`)

```sql
-- 0000_extensions.sql (Fase 1, antes del primer esquema)
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 0007_finance_constraints.sql (Fase 6)
ALTER TABLE fee_plans ADD CONSTRAINT fee_plans_no_overlap EXCLUDE USING gist
  (division_id WITH =, daterange(valid_from, coalesce(valid_to, 'infinity'::date), '[]') WITH &&) WHERE (is_active);
ALTER TABLE athlete_finance_exceptions ADD CONSTRAINT afe_no_overlap EXCLUDE USING gist
  (club_id WITH =, athlete_id WITH =, daterange(valid_from, coalesce(valid_to, 'infinity'::date), '[]') WITH &&);
ALTER TABLE salary_contracts ADD CONSTRAINT salary_contracts_no_overlap EXCLUDE USING gist
  (club_id WITH =, (coalesce(athlete_id, staff_member_id)) WITH =, daterange(valid_from, coalesce(valid_to, 'infinity'::date), '[]') WITH &&)
  WHERE (status <> 'ended');
```

> `citext`, `pgcrypto` y `btree_gist` son extensiones "trusted" en PG13+. Si el usuario de la BD compartida no tiene permiso, un DBA las crea una vez y la migración (con `IF NOT EXISTS`) las omite. El servicio valida los solapamientos antes para devolver 409 claros.

### 5.14 `relations.ts` / `index.ts`

`relations.ts` define `relations()` para el query API (`db.query.clubs.findMany({ with: { divisions: true } })`); se amplía con las tablas de cada fase. `index.ts` re-exporta todos los archivos del esquema (lo lee drizzle-kit).

---

## 6. Migraciones, contenedores y despliegue

### 6.1 Flujo Drizzle

- `drizzle.config.ts`: `dialect: 'postgresql'`, `schema: './src/db/schema/index.ts'`, `out: './drizzle/migrations'`, `dbCredentials.url` desde `DATABASE_URL`, `migrations: { table: '__drizzle_migrations', schema: 'drizzle' }`, `strict: true`.
- Scripts: `db:generate` (`drizzle-kit generate --name`), `db:custom` (`drizzle-kit generate --custom --name`), `db:check`, `db:migrate` (`node dist/db/migrate.js`), `db:migrate:dev` (`tsx src/db/migrate.ts`), `db:seed`, `db:studio`.
- `src/db/migrate.ts`: cliente dedicado → `pg_advisory_lock(hashtext('sclub:migrations'))` → `migrate(db, { migrationsFolder })` → unlock → `exit(0)`; ante un error registra el log y hace `exit(1)`. Idempotente (Drizzle registra el hash de cada archivo en `drizzle.__drizzle_migrations`).
- Migraciones por fase: `0000_extensions` (custom), `0001_core` (F1), `0002_clubs_staff_files` (F2), `0003_roster_competitions` (F3), `0004_inventory` (F4), `0005_attendance` (F5), `0006_finance` + `0007_finance_constraints` (custom) (F6), `0008_sports_history` + `0009_medical` (F7).

### 6.2 Contenedores

- `backend/Dockerfile`: `node:22-alpine` build (`npm ci`, `npm run build`) → runtime con `dist/`, `drizzle/`, `node_modules` de producción y `docker-entrypoint.sh`.
- `docker-entrypoint.sh`: `MIGRATE_ONLY=1` → `exec node dist/db/migrate.js`; `SEED_ONLY=1` → `exec node dist/db/seed.js`; `RUN_MIGRATIONS_ON_BOOT=1` → migra y sigue; luego `exec node dist/server.js`.
- `frontend/Dockerfile`: build con `ARG VITE_API_BASE_URL` (+ `VITE_APP_NAME`, `VITE_LIVE_POLL_MS`) → `nginx:alpine` con `nginx.conf` (SPA fallback; `sw.js` e `index.html` con `no-cache`; assets con hash `immutable`; puerto desde `FRONTEND_PORT` vía template).
- `docker-compose.yml` (producción, mismo patrón que Farmasnt): `backend-sclub`, `frontend-sclub` (`${DOCKER_USER}/backend-sclub:${APP_VERSION}`), `backend-migrate` (`MIGRATE_ONLY=1`), `backend-seed` (`SEED_ONLY=1`), `backend-migrate-status` con `profiles: ["tools"]`; `env_file: .env`; red externa `red-interna`; variables requeridas con `${VAR:?}`.
- `docker-compose.local.yml`: `backend` (tsx watch con volumen), `frontend` (vite dev); profile `infra` con `postgres:16-alpine`, `minio/minio` y `minio-init` (mc: bucket privado + CORS). `env_file: .env`, red `${DOCKER_NETWORK}` (compatible con un `postgres-local` existente en `red-desarrollo`, como en Farmasnt).

### 6.3 `deploy.sh` adaptado (Fase 1)

1. `source deploy.env` (si falta → abortar). Sin valores hardcodeados.
2. `VERSION=$(date +%Y%m%d%H%M)`; build y push del backend; build del frontend con `--build-arg VITE_API_BASE_URL=$API_PROD_URL`; push.
3. SSH: `.env.version` → `docker compose --env-file .env --env-file .env.version pull` → `--profile tools run --rm backend-migrate` (**se elimina** el paso `prisma migrate resolve`) → `up -d` → seed si `RUN_SEED_ON_DEPLOY` ∈ {1,true,TRUE} (misma lectura segura del `.env`) → `docker image prune -f`.
4. Si la migración falla, `set -e` aborta **antes** de `up -d` (los contenedores previos siguen sirviendo).

### 6.4 Nginx (`infra/nginx/sclub.conf.example`)

`location /api/ → backend-sclub:${API_PORT}` (con `X-Forwarded-*`), `location / → frontend-sclub:${FRONTEND_PORT}`, `client_max_body_size` acorde, headers de seguridad; TLS gestionado por el Nginx compartido.

---

## 7. Guía visual y UX (React PWA)

### 7.1 Tokens

| Token | Valor | Uso |
|---|---|---|
| `--primary` | `#059669` (hover `#047857`) | Acciones principales, navegación activa |
| `--secondary` | `#0F172A` | Sidebar, marcador, encabezados oscuros |
| `--accent` | `#F59E0B` | Destacados, badges de atención |
| `--bg` / `--surface` / `--border` | `#F8FAFC` / `#FFFFFF` / `#E2E8F0` | Fondo, tarjetas, divisores |
| `--text` / `--muted` | `#0F172A` / `#64748B` | Texto principal / secundario |
| Estados | success `#16A34A`, warning `#D97706`, danger `#DC2626`, info `#2563EB` | Feedback |
| Asistencia | presente `#16A34A`, tarde `#D97706`, ausente `#DC2626`, justificado `#2563EB`, pendiente `#94A3B8` | `StatusBadge`, contadores |
| Excepciones | Becado `#7C3AED`, Sueldo `#0D9488`, Mixto `#DB2777` | Etiquetas financieras |
| `--club-primary` | `clubs.primary_color` | Franja superior, avatar del club y chips (validado contra contraste AA) |

- Tipografía: **Inter** (UI, 14/16 base) + **Barlow Condensed** (marcadores, KPIs, dorsales). Escala 12/14/16/20/24/30/36. Grid de 4 px. Radios 8/12/16. `shadow-sm` en tarjetas.
- `lucide-react`; áreas táctiles ≥ 44 px; foco visible; contraste AA; modo oscuro opcional (F7).
- Breakpoints mobile-first: `sm 640`, `md 768` (tabla ↔ tarjetas), `lg 1024` (sidebar fija), `xl 1280`.

### 7.2 Layout y componentes clave

- **AppShell**: escritorio = Sidebar (según permisos y módulos activos; los módulos inactivos no aparecen) + Topbar con **ContextBar** (`Tenant ▸ Club ▸ Rama ▸ División ▸ Temporada`, comboboxes encadenados). Móvil = Topbar compacta (logo + chip "Sub-15 F · 2026" que abre **ContextSheet**, bottom sheet por pasos) + **BottomNav** (Inicio, Plantilla, Asistencia, Partidos, Más) + FAB de la acción principal.
- **Contexto sin recarga**: Zustand persistido; todas las query keys incluyen `{tenantId, clubId, branch, divisionId, seasonId}` ⇒ cambiar el contexto refetchea sin recargar. Una selección inválida (club archivado, división inactiva) se resetea al primer valor válido con un toast.
- **ResponsiveTable**: `<table>` en `md+` con orden/filtros; en móvil, tarjetas (título, 2–3 campos clave, menú de acciones) y paginación "Cargar más".
- **Estados obligatorios**: `Skeleton` con la forma final, `EmptyState` (ícono + texto + acción principal), `ErrorState` (mensaje según `error.code` + Reintentar), toasts, `ConfirmDialog` para acciones destructivas o irreversibles.
- **Formularios**: react-hook-form + zod con mensajes en español bajo cada campo; errores 409/422 mapeados al campo (`details.field`); botón con estado de carga; Sheet a pantalla completa en móvil.
- **KpiCard** (valor grande en Barlow, etiqueta, variación, sparkline opcional) y **QuotaBar** ("Clubes 2/3", "Módulos 1/2", warning al 100%, tooltip).

### 7.3 PWA

`vite-plugin-pwa` con `registerType: 'prompt'` (toast "Nueva versión disponible · Actualizar"), manifest (`name`, `short_name`, `start_url: '/'`, `display: 'standalone'`, `theme_color`, `background_color`, íconos 192/512 + maskable), `apple-touch-icon` y metas iOS. Workbox: precache del shell; `NetworkFirst` (timeout 3 s) para GET de solo lectura; `NetworkOnly` para mutaciones y `/public/*`; fallback offline. Botón "Instalar app" (`beforeinstallprompt`) en el menú de usuario y un banner discreto en móvil.

---

## 8. Plan por fases

> Formato por fase: Objetivo · Archivos · Migración · API · Reglas y casos borde · UX · Verificación (DoD). Las rutas llevan el prefijo `/api/v1`. "PA" = platform admin. Las rutas `clubs/:clubId/*` aplican `clubContext`.

---

### FASE 1 — Fundaciones: repo, Docker, BD, Auth y Platform Admin (tenants y cupos)

**Objetivo**: proyecto ejecutable en local y desplegable; login con Google y local; el PA gestiona tenants con `max_clubs` y `max_modules_per_club`.

**Archivos**
- Raíz: `.gitignore`, `.editorconfig`, `.env.example`, `deploy.env.example`, `deploy.sh`, `docker-compose.yml`, `docker-compose.local.yml`, `infra/nginx/sclub.conf.example`, `infra/minio/init-bucket.sh`.
- Backend: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `drizzle.config.ts`, `vitest.config.ts`, `Dockerfile`, `.dockerignore`, `docker-entrypoint.sh`; `src/{server,app}.ts`, `src/config/env.ts`; `src/db/{client,migrate,seed}.ts`; `src/db/schema/{_shared,enums,platform,tenancy,audit,index,relations}.ts`; `src/lib/{errors,crypto,jwt,google-oauth,audit,locks,pagination}.ts`; `src/plugins/{errors,security,auth,swagger}.ts`; `src/modules/health/health.routes.ts`; `src/modules/auth/{auth.routes,auth.service,auth.schemas}.ts`; `src/modules/me/me.routes.ts`; `src/modules/platform/{tenants.routes,tenants.service,tenants.schemas,users.routes}.ts`; `tests/{setup,factories,auth.test,tenants.test}.ts`.
- Frontend: `package.json`, `tsconfig*.json`, `vite.config.ts`, `tailwind.config.ts`, `postcss.config.js`, `index.html`, `Dockerfile`, `nginx.conf`, `public/icons/*`, `public/favicon.svg`; `src/{main,App,router,pwa}`, `src/config/env.ts`, `src/styles/index.css`, `src/api/{client,queryKeys,types}.ts`, `src/api/endpoints/{auth,platform}.ts`, `src/stores/auth.store.ts`, `src/hooks/{useMediaQuery,useInstallPrompt}.ts`, `src/components/ui/*` (set base), `src/components/common/{PageHeader,EmptyState,ErrorState,ResponsiveTable,KpiCard,QuotaBar,ConfirmDialog}.tsx`, `src/components/layout/{AppShell,Sidebar,Topbar,BottomNav}.tsx`, `src/components/guards/{RequireAuth,RequirePlatformAdmin}.tsx`, `src/features/auth/{LoginPage,AuthCallbackPage,ChangePasswordPage}.tsx`, `src/features/platform/{TenantsPage,TenantFormDialog,TenantDetailPage}.tsx`, `src/features/dashboard/HomePage.tsx`, `src/lib/format.ts`.

**Migración**: `0000_extensions` (custom), `0001_core` (enums de F1 + `users`, `refresh_tokens`, `oauth_states`, `tenants`, `tenant_memberships`, `audit_logs`).

**API**

| Método y ruta | Auth | Payload / Query | Respuesta | Errores |
|---|---|---|---|---|
| `GET /health` | — | — | 200 `{status, db, version}` | 503 |
| `POST /auth/login` | — (rate limit) | `{email, password}` | 200 `{accessToken, expiresIn, user}` + cookie | 401 `INVALID_CREDENTIALS`, 403 `USER_DISABLED`, 429 |
| `POST /auth/refresh` | cookie | — | 200 `{accessToken, expiresIn}` (rota la cookie) | 401 `REFRESH_INVALID` (si hay reutilización revoca la familia) |
| `POST /auth/logout` | cookie | — | 204 | — |
| `GET /auth/google/start` | — | `?returnTo=/ruta` (relativa) | 302 a Google | 400 `INVALID_RETURN_TO` |
| `GET /auth/google/callback` | — | `?code&state` | 302 `${WEB_ORIGIN}/auth/callback?status=ok&returnTo=` o `?status=error&code=` | `STATE_INVALID`, `EMAIL_NOT_VERIFIED`, `USER_NOT_FOUND`, `USER_DISABLED`, `GOOGLE_ACCOUNT_MISMATCH` |
| `POST /auth/password` | Bearer | `{currentPassword?, newPassword}` | 204 | 400 política, 401 |
| `GET /me` | Bearer | — | 200 `{user, isPlatformAdmin, mustChangePassword, memberships[{tenantId, tenantName, role, status}]}` | — |
| `GET /platform/tenants` | PA | `?search&status&page&pageSize` | lista + `usage{clubsUsed}` | 403 |
| `POST /platform/tenants` | PA | `{name, slug, maxClubs≥1, maxModulesPerClub 0..3, currency?, timezone?, locale?, contactEmail?, owner:{email, fullName, password?}}` | 201 | 409 `SLUG_TAKEN`, 400 |
| `GET /platform/tenants/:id` | PA | — | `{tenant, usage:{clubsUsed, clubs[{id,name,modulesUsed}]}, admins[]}` | 404 |
| `PATCH /platform/tenants/:id` | PA | `{name?, status?, maxClubs?, maxModulesPerClub?, contactEmail?, notes?}` | 200 | 409 `QUOTA_BELOW_USAGE {field, requested, used}` |
| `POST /platform/tenants/:id/admins` | PA | `{email, fullName, role: owner\|admin, password?}` | 201 | 409 `ALREADY_MEMBER` |
| `POST /platform/users/:id/reset-password` | PA | `{temporaryPassword}` | 204 | 404 |

**Reglas y casos borde**
- Seed idempotente: platform admin desde `SEED_PLATFORM_ADMIN_*` (sin contraseña ⇒ solo Google). Si el email no está definido, se omite y se avisa en el log.
- Owner con un email existente ⇒ se reutiliza el `user` y se crea la membresía. Todo en una transacción + audit.
- `currency` (ISO 4217), `timezone` (IANA válida vía `Intl`) y `locale`; si faltan se usan los defaults de env.
- Google con un email sin `user` (y desde la F2 sin `staff_member`) ⇒ `USER_NOT_FOUND`. Tenant `suspended` ⇒ las rutas del tenant responden 403 `TENANT_SUSPENDED`.
- `must_change_password` ⇒ solo se permiten `/auth/password`, `/auth/logout` y `/me` (403 `PASSWORD_CHANGE_REQUIRED`).
- Rate limits según env; Helmet; CORS limitado a `CORS_ORIGINS`.

**UX**
- Login: logo, botón **"Continuar con Google"** primario a todo el ancho, separador "o", formulario email/contraseña colapsable, errores inline según `code`, loading.
- `/auth/callback`: spinner → `POST /auth/refresh` → `returnTo` o error con "Volver al login".
- Platform › Tenants: `ResponsiveTable` (nombre, slug, estado, "Clubes 1/3", "Módulos máx. 2", fecha), búsqueda, filtro, EmptyState "Crea el primer tenant". `TenantFormDialog` con steppers para los cupos y una explicación de qué cuenta como módulo. Detalle con `QuotaBar` y admins.
- PWA instalable desde la F1 (manifest, íconos, toast de actualización, botón Instalar).

**Verificación (DoD)**: `docker compose -f docker-compose.local.yml --profile infra up` levanta todo; `db:migrate:dev` aplica 0000–0001 y repetirlo no cambia nada; tests (login OK/KO, rotación/reutilización de refresh, guard PA, slug duplicado 409, cupo inválido 400, `QUOTA_BELOW_USAGE`); `typecheck` + `build` en verde en back y front; Lighthouse "installable"; `docker build` de ambas imágenes; `deploy.sh` lee `deploy.env`.

---

### FASE 2 — Clubes, divisiones, sedes, módulos con cupos, personal multirrol, archivos MinIO y selector de contexto

**Objetivo**: el tenant admin crea clubes (≤ `max_clubs`), divisiones por rama, sedes y activa módulos (≤ `max_modules_per_club`); registra personal multirrol y multidivisión; el personal entra con Google y ve solo lo que le corresponde.

**Archivos**
- Backend: `src/db/schema/{files,clubs}.ts`, `people.ts` (tablas de staff), `src/db/seed-data/disciplines.ts`, `src/lib/{s3,permissions}.ts`, `src/plugins/tenant-context.ts`, `src/modules/disciplines/*`, `src/modules/clubs/{clubs,divisions,venues,modules}.{routes,service,schemas}.ts`, `src/modules/staff/{staff,roles}.{routes,service,schemas}.ts`, `src/modules/files/*`, `src/modules/tenants/{members.routes,members.service}.ts`, actualizar `me.routes.ts` (`/me/context`) y `auth.service.ts` (JIT de staff), `tests/{clubs,modules-quota,staff-permissions,files}.test.ts`.
- Frontend: `src/stores/context.store.ts`, `src/components/layout/{ContextBar,ContextSheet}.tsx`, `src/hooks/{usePermissions,useModuleEnabled,useFileUpload}.ts`, `src/components/guards/{RequirePermission,RequireModule}.tsx`, `src/components/common/{FileUploader,StatusBadge,AvatarName,SearchInput,FilterBar}.tsx`, `src/api/endpoints/{clubs,staff,files,me}.ts`, `src/features/clubs/{ClubsPage,ClubFormDialog,ClubSettingsPage,DivisionsTab,VenuesTab,ModulesTab}.tsx`, `src/features/staff/{StaffPage,StaffFormDialog,StaffDetailPage,AssignmentsEditor,RolesPage}.tsx`, `src/features/tenant/MembersPage.tsx`.

**Migración**: `0002_clubs_staff_files`. Seed: catálogo global de disciplinas (fútbol, futsal, básquet, vóley con posiciones, eventos y formaciones) + backfill de roles por defecto para los tenants existentes; la creación de tenant pasa a sembrar los roles.

**Matriz de roles por defecto**

| Rol | Permisos |
|---|---|
| DT | roster.read, staff.read, competition.read/write, match.events.write, attendance.read/manage, history.read, reports.read |
| Ayudante de campo | roster.read, competition.read, match.events.write, attendance.read/manage, history.read |
| Preparador físico | roster.read, attendance.read/manage, physical.write, history.read |
| Utilero | roster.read, inventory.read/write |
| Kinesiólogo / Fisioterapeuta / Médico | roster.read, medical.read/write, physical.write |
| Tesorero / Administrativo | roster.read, staff.read, finance.read/write, inventory.read, reports.read |

**API**

| Método y ruta | Permiso | Payload / Query | Respuesta | Errores |
|---|---|---|---|---|
| `GET /me/context` | Bearer | — | `{tenants:[{id,name,role,status,clubs:[{id,name,logoUrl,discipline,modules[],isClubAdmin,clubPerms[],divisions:[{id,name,branch,kind,perms[]}]}]}]}` | — |
| `GET /tenants/:tenantId/clubs` | miembro | `?status` | lista + `quota{limit,used}` | — |
| `POST /tenants/:tenantId/clubs` | tenant admin | `{name, shortName?, slug, disciplineId, primaryColor?, secondaryColor?, city?, foundedOn?, logoFileId?}` | 201 | 409 `QUOTA_CLUBS_EXCEEDED {limit,used}`, 409 `SLUG_TAKEN` |
| `PATCH /clubs/:clubId` | club.manage | parcial | 200 | 409 `DISCIPLINE_LOCKED` (si ya tiene divisiones) |
| `POST /clubs/:clubId/archive` · `/restore` | tenant admin | — | 200 | restore: 409 `QUOTA_CLUBS_EXCEEDED` |
| `GET /clubs/:clubId/modules` | miembro del club | — | `{modules:[{code,enabled,enabledAt}], quota:{limit,used}}` | — |
| `PUT /clubs/:clubId/modules/:code` | tenant admin | — | 200 (idempotente) | 409 `QUOTA_MODULES_EXCEEDED {limit,used}`, 400 código inválido |
| `DELETE /clubs/:clubId/modules/:code` | tenant admin | — | 204 (datos conservados) | — |
| `GET/POST /clubs/:clubId/divisions` · `PATCH/DELETE .../:id` | club.manage | `{branch, name, kind, categoryCode?, birthYearFrom?, birthYearTo?, sortOrder?}` | — | 409 `DIVISION_EXISTS`; DELETE con datos ⇒ desactiva (200 `{deactivated:true}`) |
| `GET/POST/PATCH /clubs/:clubId/venues[/:id]` | club.manage | `{name, address?, latitude?, longitude?}` | — | 409 `VENUE_EXISTS` |
| `GET /disciplines` · `GET /disciplines/:id` | Bearer | — | catálogo global + tenant con posiciones, eventos y formaciones | — |
| `POST /tenants/:tenantId/disciplines` | tenant admin | disciplina custom completa | 201 | 409 `DISCIPLINE_CODE_TAKEN` |
| `GET /permissions` | Bearer | — | catálogo con descripciones | — |
| `GET/POST/PATCH/DELETE /tenants/:tenantId/staff-roles[/:id]` | tenant admin | `{code, name, permissions[]}` | — | 409 `ROLE_IN_USE`, 422 `UNKNOWN_PERMISSION` |
| `GET /clubs/:clubId/staff` | staff.read | `?divisionId&roleId&status&search&page` | lista con asignaciones | — |
| `POST /clubs/:clubId/staff` | staff.write | `{firstName,lastName,email,phone?,documentNumber?,licenseInfo?,photoFileId?,isClubAdmin?, assignments:[{divisionId,staffRoleId,startsOn,isHead?}], localPassword?}` | 201 | 409 `STAFF_EMAIL_EXISTS`, 422 `DIVISION_NOT_IN_CLUB` |
| `PATCH /clubs/:clubId/staff/:id` · `POST .../:id/deactivate` | staff.write | — | 200 | 422 `CANNOT_DEACTIVATE_SELF` |
| `POST .../staff/:id/assignments` · `PATCH .../assignments/:aid` | staff.write | `{divisionId,staffRoleId,startsOn,isHead?}` / `{endsOn}` | 201/200 | 409 `ASSIGNMENT_EXISTS`, 409 `HEAD_ALREADY_ASSIGNED` |
| `GET/POST /tenants/:tenantId/members` · `PATCH .../members/:id` | tenant owner | `{email, fullName, role}` | — | 422 `LAST_OWNER` |
| `POST /files/presign` | Bearer + permiso según purpose | `{purpose, clubId?, fileName, mimeType, sizeBytes}` | 201 `{fileId, uploadUrl, method:'PUT', headers, expiresAt}` | 422 `FILE_TYPE_NOT_ALLOWED`, 422 `FILE_TOO_LARGE` |
| `POST /files/:id/confirm` | dueño | — | 200 `{file}` | 409 `FILE_NOT_UPLOADED`, 422 `FILE_MISMATCH` |
| `GET /files/:id/url` | según purpose | — | `{url, expiresAt}` | 404 |

**Reglas y casos borde**
- Cupos con `FOR UPDATE` sobre el tenant; cuentan los clubes `active` y los módulos por club (el Base no cuenta). Bajar `max_modules_per_club` ⇒ 409 si algún club excede (`details.clubs[]`).
- Staff: email único por club; la misma persona en dos clubes = dos `staff_members` con el mismo `user`. JIT con Google: vincula todos los `staff_members` activos con ese email y crea la membresía `member` si falta.
- La división de una asignación debe pertenecer al club del staff; un solo `is_head` por división y rol activo.
- Permisos efectivos = unión de los roles de las asignaciones activas (`ends_on` nulo o futuro); staff `inactive` ⇒ ninguno; `is_club_admin` ⇒ todos los del club.
- Disciplinas globales de solo lectura para los tenants.

**UX**
- ContextBar/ContextSheet operativos (divisiones agrupadas por rama en chips; la temporada queda deshabilitada hasta la F3).
- Clubes: tarjetas (logo, disciplina, color, divisiones, módulos) + `QuotaBar`; "Nuevo club" deshabilitado al llegar al límite con el tooltip "Límite del plan alcanzado — contacta al administrador de la plataforma".
- Módulos: una tarjeta por módulo con `Switch` y "Módulos 1/2"; al llegar al límite los switches apagados se deshabilitan; desactivar pide confirmación ("Los datos se conservan").
- Divisiones agrupadas por rama con reordenamiento; sedes en una lista simple.
- Personal: avatar + chips "DT · Sub-19", "Ayudante · Mayor"; `AssignmentsEditor` en filas; detalle con pestañas Datos / Asignaciones / Acceso.
- `FileUploader`: arrastrar o cámara, progreso, vista previa, reintento.

**Verificación (DoD)**: cupos con concurrencia (2 peticiones con 1 cupo libre ⇒ 1 OK), módulos (límite, idempotencia, datos conservados, `requireModule` → 403), aislamiento por división (un DT de Sub-19 no ve Sub-15), aislamiento por tenant (404), JIT de Google, presign + confirm contra el MinIO local.

---

### FASE 3 — Plantillas (atletas, tutores, plantel por división) + Temporadas y Competencias

**Objetivo**: registrar atletas e inscribirlos en divisiones; temporadas, rivales, competencias multiformato, fixture, resultados, tabla y llaves.

**Archivos**
- Backend: `src/db/schema/people.ts` (atletas, tutores, roster), `src/db/schema/competitions.ts`, `src/modules/athletes/{athletes,guardians,roster}.{routes,service,schemas}.ts`, `src/modules/competitions/{seasons,opponents,competitions,fixtures,matches,standings}.{routes,service,schemas}.ts`, `src/modules/competitions/lib/{round-robin,standings,bracket}.ts`, `tests/{athletes,roster,fixtures,standings}.test.ts`.
- Frontend: `src/api/endpoints/{athletes,competitions}.ts`, `src/features/roster/{RosterPage,AthleteFormDialog,AthleteDetailPage,GuardiansEditor,AddToDivisionDialog}.tsx`, `src/features/competitions/{SeasonsPage,OpponentsPage,CompetitionsPage,CompetitionWizard,CompetitionDetailPage,FixtureTab,StandingsTab,BracketTab,MatchFormDialog,ResultDialog,MatchDetailPage}.tsx`, actualizar `ContextBar` (temporada).

**Migración**: `0003_roster_competitions`.

**API — Plantillas**

| Método y ruta | Permiso | Payload / Query | Respuesta | Errores |
|---|---|---|---|---|
| `GET /clubs/:clubId/athletes` | roster.read (división) | `?divisionId&branch&status&search&page` | `{athlete, rosterEntries[], age}` | — |
| `GET /clubs/:clubId/athletes/lookup` | roster.write | `?documentType&documentNumber` o `?email` | `{exists, athleteId?, inThisClub}` | — |
| `POST /clubs/:clubId/athletes` | roster.write | `{firstName,lastName,documentType,documentNumber,birthDate,sex,email?,phone?,address?,nationality?,photoFileId?,dominantSide?,baseHeightCm?,baseWeightKg?, guardians[], roster:{divisionId,jerseyNumber?,positionId?,joinedOn,isBillingPrimary?}, allowOutOfCategory?}` | 201 (+ `warnings[]`) | 409 `ATHLETE_DOCUMENT_EXISTS {athleteId}`, 409 `ATHLETE_EMAIL_EXISTS`, 409 `JERSEY_NUMBER_TAKEN`, 422 `GUARDIAN_REQUIRED`, 422 `BIRTH_YEAR_OUT_OF_RANGE`, 422 `SEX_BRANCH_MISMATCH` |
| `GET/PATCH /clubs/:clubId/athletes/:id` | roster.read/write | — | detalle (+ `availability` desde la F7) | 409 email duplicado |
| `POST /clubs/:clubId/athletes/:id/roster` | roster.write | `{divisionId, jerseyNumber?, positionId?, joinedOn, isGuest?, isBillingPrimary?}` | 201 | 409 `ALREADY_IN_DIVISION`, 409 `JERSEY_NUMBER_TAKEN` |
| `PATCH /clubs/:clubId/roster-entries/:id` | roster.write | `{jerseyNumber?, positionId?, status?, leftOn?, isBillingPrimary?}` | 200 | 409 `BILLING_PRIMARY_EXISTS` |
| `GET/POST/PATCH/DELETE /clubs/:clubId/athletes/:id/guardians[/:gid]` | roster.write | `{fullName, relationship, phone, email?, documentNumber?, isPrimary?}` | — | 422 `GUARDIAN_REQUIRED` (último tutor de un menor) |

**API — Temporadas y competencias**

| Método y ruta | Permiso | Payload | Respuesta | Errores |
|---|---|---|---|---|
| `GET/POST/PATCH /clubs/:clubId/seasons[/:id]` | competition.write (club) | `{name, startsOn, endsOn}` | — | 409 `SEASON_EXISTS`, 400 fechas |
| `POST /clubs/:clubId/seasons/:id/activate` · `/close` | club.manage | — | 200 | close: 409 `SEASON_HAS_OPEN_MATCHES {count}` |
| `GET/POST/PATCH /clubs/:clubId/opponents[/:id]` | competition.write | `{name, shortName?, city?, logoFileId?}` | — | 409 `OPPONENT_EXISTS` |
| `GET /clubs/:clubId/competitions` | competition.read | `?seasonId&divisionId` | lista | — |
| `POST /clubs/:clubId/competitions` | competition.write (división) | `{seasonId, divisionId, name, organizer?, format, legs:1\|2, pointsWin?, pointsDraw?, pointsLoss?, tiebreakers?, opponentIds[], groups?:{count, advancePerGroup}, knockoutTeams?: 2\|4\|8\|16}` | 201 con stages y teams (incluye el propio club) | 422 `NOT_ENOUGH_TEAMS`, 422 `INVALID_KNOCKOUT_SIZE`, 409 `SEASON_CLOSED` |
| `POST /clubs/:clubId/competitions/:id/fixtures/generate` | competition.write | `{stageId, startDate, intervalDays, defaultTime, replace?}` | 201 `{created}` | 409 `FIXTURES_ALREADY_EXIST`, 409 `HAS_FINISHED_MATCHES` |
| `POST .../competitions/:id/stages/:stageId/advance` | competition.write | — | 200 llaves desde la tabla | 409 `STAGE_NOT_FINISHED` |
| `GET /clubs/:clubId/matches` | competition.read | `?seasonId&divisionId&competitionId&from&to&status&ownOnly` | lista | — |
| `POST .../competitions/:id/matches` · `PATCH /clubs/:clubId/matches/:id` | competition.write | `{stageId?, roundLabel?, matchday?, homeTeamId, awayTeamId, venueId?, venueText?, scheduledAt?, durationMinutes?}` | 201/200 | 422 `TEAM_NOT_IN_COMPETITION`, 409 `MATCH_LOCKED` |
| `POST .../matches/:id/result` | competition.write | `{homeScore, awayScore, homePenalties?, awayPenalties?}` | 200 (`finished`) | 422 `PENALTIES_NOT_ALLOWED`, 422 `PENALTIES_REQUIRED` |
| `POST .../matches/:id/status` | competition.write | `{status: postponed\|cancelled\|scheduled\|live, scheduledAt?}` | 200 | 409 `INVALID_STATUS_TRANSITION` |
| `GET .../competitions/:id/standings` | competition.read | `?stageId&group` | `[{team, played, won, drawn, lost, gf, ga, gd, points, form[]}]` | — |
| `GET .../competitions/:id/bracket` | competition.read | — | rondas, llaves, ganadores | — |

**Reglas y casos borde**
- Identificación por documento: si ya existe en el tenant, la UI ofrece "Agregar a esta división" (no se duplica).
- Menor de 18 ⇒ ≥ 1 tutor y exactamente un primario.
- Año de nacimiento fuera del rango ⇒ 422 salvo `allowOutOfCategory` (auditado). Rama vs. `sex` incompatible ⇒ 422 (`mixed` acepta ambos).
- Email del atleta único en el tenant; warning si no es `@gmail.com`.
- Una inscripción activa por división; dorsal único por división; una `is_billing_primary` por club (la primera la recibe por defecto).
- Baja = `left_on` + `status=left`. `transferred_out`/`retired` cierran las inscripciones activas.
- Round-robin con el método del círculo (bye si los equipos son impares); `legs=2` invierte la localía. `replace` solo sin partidos finalizados.
- La tabla cuenta los `finished` de etapas `league`/`group`; desempates según `tiebreakers` (`head_to_head` entre los empatados). Partidos entre terceros = matches con `isOwnMatch=false`.
- Knockout ida/vuelta por `tieKey`: global y luego penales (sin gol de visitante). Penales solo en knockout con empate.
- Temporada `closed` ⇒ todo de solo lectura (409 `SEASON_CLOSED`/`MATCH_LOCKED`).
- `friendly`: "Amistosos {temporada}" con equipos a demanda; sin tabla.

**UX**
- Plantilla: tabla (foto, dorsal, nombre, posición, edad, estado); en móvil, tarjetas con foto y dorsal grande; FAB "Agregar atleta"; wizard de 3 pasos (Identidad → Contacto y tutor → Inscripción) con la búsqueda por documento primero.
- Ficha del atleta: cabecera + pestañas dinámicas según módulos y permisos.
- `CompetitionWizard` con tarjetas ilustradas (Liga, Copa, Liga + Copa, Grupos + Copa) → equipos → reglas. Detalle: Fixture (agrupado por fecha), Tabla (resalta al club; en móvil PJ, DG, Pts), Llaves (scroll horizontal).
- `ResultDialog` con steppers grandes; penales solo si aplica.

**Verificación (DoD)**: duplicado por documento, regla de tutor, dorsal único, fixture con equipos pares/impares y 1–2 vueltas, tabla con desempates, llave ida/vuelta con penales, bloqueo de temporada cerrada.

---

### FASE 4 — Inventario + Reportes dinámicos (pestaña Base y registry de módulos)

**Objetivo**: control completo de activos, material e indumentaria con trazabilidad; Reportes con la pestaña Base y el mecanismo de pestañas automáticas por módulo.

**Archivos**
- Backend: `src/db/schema/inventory.ts`, `src/modules/inventory/{categories,items,operations,loans,movements}.{routes,service,schemas}.ts`, `src/modules/reports/{registry,reports.routes,base.reports}.ts`, `src/lib/csv.ts`, `tests/{inventory,reports-base}.test.ts`.
- Frontend: `src/api/endpoints/{inventory,reports}.ts`, `src/features/inventory/{InventoryPage,ItemFormDialog,ItemDetailPage,LotDialog,WriteOffDialog,LoanDialog,ReturnDialog,PermanentDeliveryDialog,BulkDeliveryWizard,LoansPage,MovementsPage}.tsx`, `src/features/reports/{ReportsPage,BaseReportTab,ReportFilters,ExportButton}.tsx`, pestaña "Inventario" en la ficha del atleta/staff.

**Migración**: `0004_inventory`.

**API — Inventario** (`inventory.read` / `inventory.write` en el club)

| Método y ruta | Payload / Query | Respuesta | Errores |
|---|---|---|---|
| `GET/POST/PATCH /clubs/:clubId/inventory/categories[/:id]` | `{name, kind}` | — | 409 `CATEGORY_EXISTS` |
| `GET /clubs/:clubId/inventory/items` | `?kind&categoryId&lowStock&search&page` | `qtyAvailable`, `qtyOnLoan`, `isLowStock` | — |
| `POST /clubs/:clubId/inventory/items` (**alta**) | `{categoryId, sku, name, kind, unit, size?, color?, apparelVariant?, minStock?, description?, initialQuantity≥0, unitCost?}` | 201 (+ movimiento `initial`) | 409 `SKU_TAKEN`, 422 `CATEGORY_KIND_MISMATCH` |
| `PATCH .../items/:id` | descriptivos (no cantidades) | 200 | — |
| `POST .../items/:id/lots` (**ingreso de lote**) | `{quantity>0, unitCost?, supplier?, documentRef?, receivedOn, registerExpense?}` | 201 | 422 `FINANCE_MODULE_DISABLED` |
| `POST .../items/:id/write-offs` (**baja**) | `{quantity>0, reason}` | 201 | 409 `INSUFFICIENT_STOCK {available}` |
| `POST .../items/:id/loans` (**entrega temporal**) | `{quantity, recipient:{type, staffId?\|athleteId?\|name?}, divisionId?, dueOn?}` | 201 | 409 `INSUFFICIENT_STOCK`, 422 `RECIPIENT_NOT_IN_CLUB` |
| `POST .../inventory/loans/:id/returns` | `{quantityReturned≥0, quantityLost≥0, note?}` (suma > 0) | 200 | 422 `RETURN_EXCEEDS_PENDING`, 409 `LOAN_CLOSED` |
| `POST .../items/:id/permanent-deliveries` (**entrega definitiva**) | `{quantity, recipient, divisionId?, reason?}` | 201 | 409 `INSUFFICIENT_STOCK` |
| `POST .../items/:id/adjustments` (club admin) | `{direction: in\|out, quantity, reason}` | 201 | 409 `INSUFFICIENT_STOCK` |
| `POST /clubs/:clubId/inventory/bulk-deliveries` | `{type: loan\|permanent, items:[{itemId, quantity}], recipients:[{type, id}], dueOn?, divisionId?}` | 201 `{batchId, movements}` (todo o nada) | 409 `INSUFFICIENT_STOCK {itemId, required, available}` |
| `GET .../inventory/movements` | `?itemId&type&from&to&recipientType&recipientId&page` | historial | — |
| `GET .../inventory/loans` | `?status=open\|overdue\|returned&recipientId&page` | overdue = abierto y `due_on < hoy` (tz del tenant) | — |
| `GET /clubs/:clubId/athletes/:id/inventory` · `GET /clubs/:clubId/staff/:id/inventory` | — | préstamos abiertos + entregas definitivas | — |

**Reglas y casos borde**
- Cada operación = 1 transacción: `SELECT item FOR UPDATE` → validar el saldo → movimiento → actualizar `qty_available`/`qty_on_loan` (los CHECK de la BD como red de seguridad).
- Préstamo: `available -= q; on_loan += q`. Devolución: `on_loan -= (r+l); available += r`; la pérdida genera `loan_lost`. Estado `returned` / `closed_with_loss` / `partially_returned`.
- Entrega definitiva: `available -= q` con traza del receptor.
- Destinatario: staff activo o atleta con inscripción activa en el club.
- Los ítems con movimientos no se borran (`isActive=false`); un ítem inactivo solo admite devoluciones.
- `registerExpense` se habilita en la F6 (hook `onLotReceived`); en la F4 la UI oculta el checkbox si Finanzas está inactivo.

**API — Reportes** (`reports.read`)
- `GET /clubs/:clubId/reports/tabs` → `[{key:'base', label:'Base'}, ...]` (pestañas de módulos solo si el módulo está activo **y** el usuario tiene el permiso del dominio).
- `GET /clubs/:clubId/reports/base/roster?divisionId&branch` · `/base/staff` · `/base/competitions?seasonId&divisionId` · `/base/inventory?from&to`.
- Todos aceptan `?format=csv` (UTF-8 con BOM).
- **Registry**: `registerReportProvider({ module, tabKey, label, permission, routes })`; F5–F7 registran su provider sin tocar Base.

**UX**
- Inventario: segmentos `Activos | Material | Indumentaria`; "Disponible 12 · Prestado 4"; badge "Bajo stock"; menú de acciones por ítem; detalle con un `Timeline` de movimientos.
- `BulkDeliveryWizard` (p. ej. "Uniforme local a la Sub-15"): ítems/tallas → destinatarios desde la plantilla (selección múltiple) → resumen.
- Préstamos: filtro "Vencidos" con conteo, chip de días de atraso, devolución en 2 taps.
- Reportes: `Tabs` dinámicas, filtros que heredan el contexto, KPIs, gráfico, tabla y "Exportar CSV".

**Verificación (DoD)**: stock insuficiente, concurrencia sobre el último ítem, devolución parcial con pérdida, bulk todo o nada, overdue según la tz, `/reports/tabs` reacciona al activar o desactivar módulos, CSV válido.

---

### FASE 5 — Módulo Asistencia (QR estático + ubicación + Google OAuth ligero + justificaciones + operación en paralelo)

**Objetivo**: sesiones fijas y ocasionales en paralelo por sede y división; check-in mediante **QR estático** (endpoint único permanente) con identidad Google y **geolocalización**; detección automática de la sesión (A/B/C) por geofence; justificaciones por enlace; marcación manual auditada; reporte de asistencia por sesiones.

**Archivos**
- Backend: `src/db/schema/attendance.ts`, `src/lib/{device,geo}.ts`, `src/modules/attendance/{schedules,sessions,records,requests}.{routes,service,schemas}.ts`, `src/modules/attendance/public/{checkin.routes,absence.routes,public-token}.ts`, actualizar el callback de Google (despacho por `purpose`), `src/jobs/{scheduler,attendance.jobs}.ts`, `src/modules/reports/attendance.reports.ts`, `tests/{attendance-sessions,attendance-checkin,attendance-requests,attendance-jobs}.test.ts`.
- Frontend: `src/api/endpoints/attendance.ts`, `src/features/attendance/{AttendancePage,SchedulesTab,ScheduleFormDialog,SessionsTab,SessionFormDialog,LiveSessionPage,LiveCounters,CheckinQrPanel,LocationPrompt,ManualMarkSheet,SessionRecordsTable,RequestsPage,RequestReviewDialog,JustifyLinkCard}.tsx`, `src/features/attendance/public/{CheckinResultPage,JustifyStartPage,JustifyFormPage,MyRequestsList}.tsx`, `src/components/layout/PublicLayout.tsx`, `src/features/reports/AttendanceReportTab.tsx`.

**Migración**: `0005_attendance`.

**Modelo temporal**
- `checkin_opens_at = scheduled_start − opens_minutes_before`; `checkin_closes_at = scheduled_end` (editable).
- Umbral = `max(scheduled_start, opened_at) + tolerance_minutes` (si se abre tarde, la tolerancia corre desde la apertura).
- `scanAt ≤ umbral` ⇒ `present`; `umbral < scanAt ≤ checkin_closes_at` ⇒ `late`; después ⇒ `SESSION_CLOSED`.
- `scanAt` = hora del servidor al **verificar la ubicación** (guardada en `oauth_states.payload` y en el token público de check-in).
- Elegibles = atletas con inscripción activa en las divisiones de la sesión en la fecha; si está ligada a un partido con convocatoria (F7) ⇒ los convocados.

**QR estático y geolocalización**
- **Endpoint único permanente** (sin token ni rotación): `${API_PUBLIC_URL}/api/v1/public/attendance/checkin` → inicia Google OAuth (`prompt=select_account`). Siempre se puede usar.
- Tras el callback, el frontend muestra `LocationPrompt` y pide geolocalización (`navigator.geolocation.getCurrentPosition`, `enableHighAccuracy: true`).
- El frontend envía `{lat, lng, accuracy}` a `POST /public/attendance/locate` con un **public token** (scope `attendance_locate`, `athleteId`, `tenantId`, `scanAt`).
- El backend resuelve la(s) sesión(es) `open` elegibles: distancia **haversine** a la sede (`venues.latitude/longitude`); cumple si `distance <= radius + accuracy` (radio = `geofence_radius_meters` de la sesión o `ATTENDANCE_GEOFENCE_RADIUS_METERS`; precisión máxima `ATTENDANCE_LOCATION_ACCURACY_METERS`, si `accuracy` es peor ⇒ `LOCATION_TOO_IMPRECISE`). Marca `present`/`late` en **todas** las sesiones que cumplan (A/B/C en paralelo); si ninguna ⇒ `OUT_OF_GEOFENCE`.
- `location_required=false` en la sesión ⇒ check-in por tiempo sin ubicación.
- Cookie httpOnly `DEVICE_COOKIE_NAME` (uuid, 1 año); `device_hash = HMAC(DEVICE_COOKIE_SECRET, deviceId)`; unique `(session_id, device_hash)`. Limitación: el modo incógnito lo evade (mitigado con geolocalización, rate limit y feed con fotos).

**API — Gestión** (`attendance.read` / `attendance.manage` en las divisiones de la sesión; `requireModule('attendance')`)

| Método y ruta | Payload / Query | Respuesta | Errores |
|---|---|---|---|
| `GET/POST/PATCH /clubs/:clubId/attendance/schedules[/:id]` | `{title, eventType, divisionIds[], venueId?, weekdays[1..7], startTime, endTime, validFrom, validTo?, toleranceMinutes?, opensMinutesBefore?}` | — | 422 `DIVISION_NOT_IN_CLUB`, 400 |
| `POST .../schedules/:id/deactivate` | — | 200 (cancela las sesiones futuras `scheduled`) | — |
| `GET .../attendance/sessions` | `?from&to&divisionId&status&venueId` | lista con `counts` | — |
| `POST .../attendance/sessions` (ocasional) | `{title, eventType, divisionIds[], venueId?, scheduledStart, scheduledEnd, toleranceMinutes?, opensMinutesBefore?, matchId?, allowOverlap?}` | 201 | 422 `SESSION_TOO_LONG` (> 12 h), 409 `SESSION_OVERLAP {sessionIds}` |
| `POST .../sessions/:id/open` | — | 200 | 409 `SESSION_NOT_OPENABLE` |
| `GET .../sessions/:id/live` | — | `{session, counts:{expected,present,late,absent,justified,pending}, recent:[{athlete, status, checkedInAt, photoUrl}], qr:{url: ${API_PUBLIC_URL}/api/v1/public/attendance/checkin}}` | — |
| `GET .../sessions/:id/records` | — | elegibles con estado (`pending` si no hay registro) | — |
| `PUT .../sessions/:id/records/:athleteId` | `{status, reason?}` | 200 | 422 `REASON_REQUIRED`, 422 `ATHLETE_NOT_ELIGIBLE` |
| `POST .../sessions/:id/records/bulk` | `{athleteIds[], status, reason?}` | 200 `{updated}` | 422 |
| `POST .../sessions/:id/close` | — | 200 `{absent, justified}` | 409 `SESSION_NOT_OPEN` |
| `POST .../sessions/:id/cancel` | `{reason}` | 200 | 409 `SESSION_HAS_RECORDS` |
| `GET .../attendance/requests` | `?status&divisionId&from&to` | lista | — |
| `POST .../requests/:id/approve` | `{note?}` | 200 `{request, affectedRecords[]}` | 409 `REQUEST_NOT_PENDING` |
| `POST .../requests/:id/reject` | `{note}` (obligatoria) | 200 | 409 `REQUEST_NOT_PENDING` |
| `GET .../attendance/justify-link` | — | `{url: ${WEB_ORIGIN}/a/justify?c=<tenantSlug>.<clubSlug>}` | — |

**API — Pública** (rate limit `RATE_LIMIT_PUBLIC_PER_MIN`)

| Método y ruta | Comportamiento |
|---|---|
| `GET /public/attendance/checkin` | **QR estático**: sin token. Crea `oauth_state{attendance_checkin, scanAt, deviceHash}` → 302 a Google (`prompt=select_account`). |
| `GET /auth/google/callback` (`attendance_checkin`) | id_token verificado → atleta por email en el tenant → emite **public token** (scope `attendance_locate`, `athleteId`, `tenantId`, `scanAt`) → 302 `${WEB_ORIGIN}/a/checkin#token=<publicToken>`. Errores: `ATHLETE_NOT_FOUND`, `EMAIL_NOT_VERIFIED`, `OAUTH_CANCELLED`, `STATE_EXPIRED`. |
| `POST /public/attendance/locate` | Bearer public token + `{lat, lng, accuracy}` → resuelve sesión(es) por geofence → insert (`source=qr`, `checked_in_at=scanAt`, `location_lat/lng/accuracy`) → `{results:[{sessionId, status}], resultToken}`. Errores: `OUT_OF_GEOFENCE`, `LOCATION_TOO_IMPRECISE`, `ATHLETE_NOT_IN_SESSION`, `SESSION_CLOSED`, `DEVICE_ALREADY_USED`. Idempotente: si ya marcó ⇒ `ALREADY_CHECKED_IN` con su estado. |
| `GET /public/attendance/result?r=` | `{athleteName, photoUrl?, results:[{sessionTitle, status, checkedInAt}], clubName, clubLogoUrl}` |
| `GET /public/absence/start?c=` | Resuelve el club → `oauth_state{absence_request, clubId}` → 302 a Google. |
| `GET /auth/google/callback` (`absence_request`) | Atleta activo en el club ⇒ 302 `${WEB_ORIGIN}/a/justify/form#token=<publicToken>`; si no ⇒ `/a/justify?error=ATHLETE_NOT_FOUND`. |
| `GET /public/absence/context` | Bearer public token → `{athlete, club, sessions[] (hoy−MAX_DAYS_BACK..hoy+MAX_DAYS_AHEAD, elegibles, no canceladas), myRequests[]}` |
| `POST /public/absence/files/presign` · `POST /public/absence/files/:id/confirm` | Adjunto `absence_attachment` |
| `POST /public/absence/requests` | `{sessionId?, requestedDate, reason(5..1000), attachmentFileId?}` → 201. Errores: 409 `REQUEST_ALREADY_EXISTS`, 422 `DATE_OUT_OF_RANGE`, 422 `SESSION_NOT_ELIGIBLE`, 409 `SESSION_ALREADY_ATTENDED`. |

**Reglas de justificación**
- Aprobar con sesión: `absent`/`late`/sin registro ⇒ `justified` (`source=justification`); `present` ⇒ sin cambios (se informa). Aprobar por fecha ⇒ todas las sesiones elegibles de esa fecha.
- Aprobada antes del cierre ⇒ al cerrar queda `justified` en lugar de `absent`.
- Pendiente al cierre ⇒ `absent`; aprobada después ⇒ pasa a `justified` (con su registro de cambio).
- Rechazo ⇒ sin cambios; el atleta ve el estado y la nota en "Mis solicitudes".
- Todo cambio ⇒ `attendance_record_changes`; editar una sesión cerrada exige motivo.

**Jobs**: `generateSessions` (idempotente, tz del tenant) y `autoClose` (misma lógica que el cierre manual, `closed_by=null`).

**Reporte "Asistencia"**: `GET /clubs/:clubId/reports/attendance?from&to&divisionId&eventType` → % por división y atleta, ranking de inasistencias, tardanzas, justificadas, sesiones sin tomar; CSV.

**UX**
- **LiveSessionPage**: **QR estático** grande (endpoint permanente, sin anillo de rotación) con "Comparte este QR"; título, sede, divisiones y hora; 4 contadores grandes con color de estado + "Pendientes"; feed de los últimos check-ins (foto, nombre, hora, badge); botones "Marcación manual" (`ManualMarkSheet` con P/T/A/J segmentados por atleta) y "Cerrar sesión" (confirmación con el resumen). Modo pantalla completa; polling `VITE_LIVE_POLL_MS`; banner "Reconectando…" si se pierde la conexión.
- **LocationPrompt** (página pública `/a/checkin`): logo del club, "Para marcar tu asistencia necesitamos tu ubicación", botón **Compartir ubicación**; estados de permiso denegado/timeout con instrucciones; al obtener coords llama a `/public/attendance/locate` y muestra el resultado.
- **Paralelo**: tarjetas de las sesiones del día (sede, división, estado, mini contadores); varias "En vivo" a la vez.
- `CheckinResultPage` (sin AppShell, bundle mínimo): logo del club, ícono grande ✓ / reloj / ✕, "¡Listo, Juan! Presente · 18:02" (o varias líneas si A/B/C) o un error con instrucciones claras.
- **Justificación**: `JustifyStartPage` (club + "Continuar con Google"); `JustifyFormPage` (sesiones en tarjetas por fecha o "Todo el día", motivo con contador, adjunto con la cámara, botón **Enviar** grande → éxito + "Mis solicitudes" con badges). Token expirado ⇒ "Tu sesión expiró" + reingresar.
- **RequestsPage**: bandeja con badge de pendientes en la navegación; tarjeta con atleta, sesión, motivo, visor del adjunto; Aprobar/Rechazar (nota obligatoria al rechazar).
- `JustifyLinkCard`: enlace + QR imprimible.

**Verificación (DoD)**: endpoint QR estático siempre disponible (sin token), geofence dentro/fuera (haversine), `accuracy` peor que `ATTENDANCE_LOCATION_ACCURACY_METERS` → `LOCATION_TOO_IMPRECISE`, `location_required=false` marca por tiempo, **detección en paralelo A/B/C** (una, varias o ninguna), present/late/cerrado con reloj simulado, dispositivo duplicado, atleta no elegible, idempotencia, aprobación antes y después del cierre y por fecha, edición manual auditada, `generateSessions` idempotente; reporte de asistencia por sesiones; e2e manual con un teléfono real (permiso de ubicación + redirect URI local registrado en Google).

---

### FASE 6 — Módulo Finanzas (mensualidades, sueldos, jugadores excepción, ingresos/egresos, flujo y balances)

**Objetivo**: cobros y pagos sin duplicidades, excepciones aplicadas correctamente, un libro único de transacciones y tableros.

**Archivos**
- Backend: `src/db/schema/finance.ts`, `src/lib/money.ts`, `src/modules/finance/{categories,fee-plans,exceptions,fee-charges,salaries,transactions,sponsorships,transfers,dashboard}.{routes,service,schemas}.ts`, `src/modules/finance/{ledger,hooks}.ts`, `src/jobs/finance.jobs.ts`, `src/modules/reports/finance.reports.ts`, `tests/{fee-charges,exceptions,payments,salaries,ledger,transfers,finance-dashboard}.test.ts`.
- Frontend: `src/api/endpoints/finance.ts`, `src/features/finance/{FinanceDashboardPage,FeePlansPage,FeeChargesPage,ChargePaymentDialog,ExceptionsPage,ExceptionFormDialog,SalariesPage,ContractFormDialog,PayablePaymentDialog,TransactionsPage,TransactionFormDialog,SponsorshipsPage,TransfersPage,ExceptionBadge}.tsx`, `src/features/reports/FinanceReportTab.tsx`, pestaña "Finanzas" en la ficha del atleta.

**Migraciones**: `0006_finance` (+ `inventory_lots.finance_transaction_id`), `0007_finance_constraints` (custom EXCLUDE). Seed/backfill de `finance_categories` del sistema (y en la creación de tenant).

**API** (`finance.read` / `finance.write`; `requireModule('finance')`; prefijo `/clubs/:clubId/finance`)

| Método y ruta | Payload / Query | Respuesta | Errores |
|---|---|---|---|
| `GET/POST/PATCH /categories[/:id]` | `{direction, code, name}` | — | 409 `CATEGORY_EXISTS` |
| `GET/POST/PATCH /fee-plans[/:id]` | `{divisionId, name, amount, dueDay, validFrom, validTo?}` | — | 409 `FEE_PLAN_OVERLAP` |
| `GET/POST/PATCH /exceptions[/:id]` | `{athleteId, type, scholarshipPercent?, exemptFee?, salaryContractId?, reason, validFrom, validTo?}` | `{exception, recalculatedCharges, skippedChargesWithPayments}` | 409 `EXCEPTION_OVERLAP`, 422 `INVALID_EXCEPTION_COMBINATION`, 422 `CONTRACT_NOT_FOR_ATHLETE` |
| `POST /fee-charges/generate` | `{period:'YYYY-MM', divisionIds?}` | `{created, waived, skippedExisting, withoutPlan[]}` | 422 `PERIOD_INVALID` |
| `GET /fee-charges` | `?period&divisionId&status&athleteId&exceptionType&page` | lista + `summary` | — |
| `POST /fee-charges/:id/payments` | `{amount, method, paidAt, reference?, receiptNumber?}` | 201 `{payment, charge}` | 409 `OVERPAYMENT {pending}`, 409 `CHARGE_NOT_PAYABLE` |
| `POST /fee-payments/:id/void` | `{reason}` | 200 | 409 `ALREADY_VOIDED` |
| `POST /fee-charges/:id/waive` · `/cancel` | `{reason}` | 200 | 409 `CHARGE_HAS_PAYMENTS` |
| `GET/POST/PATCH /salary-contracts[/:id]` | `{payeeType, athleteId?\|staffMemberId?, divisionId?, amount, payDay, validFrom, validTo?, notes?}` | — | 409 `CONTRACT_OVERLAP` |
| `POST /salary-payables/generate` · `GET /salary-payables` | `{period}` / filtros | — | — |
| `POST /salary-payables/:id/payments` · `POST /salary-payments/:id/void` | `{amount, method, paidAt, reference?}` / `{reason}` | — | 409 `OVERPAYMENT` |
| `GET/POST /transactions` · `POST /transactions/:id/void` | `{direction, categoryId, amount, occurredOn, description, divisionId?, seasonId?, counterparty?, attachmentFileId?}` | — | 422 `CATEGORY_DIRECTION_MISMATCH`, 409 `AUTO_TRANSACTION_VOID_VIA_SOURCE` |
| `GET/POST/PATCH /sponsorships[/:id]` · `POST /sponsorship-installments/:id/receive` | `{sponsorName, amount, recurrence, startsOn, endsOn?, description?, contractFileId?}` | cuotas generadas | 409 `INSTALLMENT_ALREADY_RECEIVED` |
| `GET/POST /transfers` | `{athleteId, direction, counterpartyClub, amount, transferDate, contractRef?, notes?, closeRosterEntries?}` | 201 | 422 `ATHLETE_NOT_IN_CLUB` |
| `GET /dashboard` | `?from&to&divisionId&seasonId` | `{income, expense, net, receivablesPending, payablesPending, byCategory[], monthly[], exceptions:{becado,sueldo,mixto}}` | — |
| `GET /cash-flow` | `?from&to&groupBy=month\|division\|category` | serie | — |
| `GET /balance` | `?seasonId` o `?from&to` | capitales + ingresos − egresos por categoría | — |
| `GET /receivables` | `?asOf` | antigüedad 0–30/31–60/61–90/>90 por atleta | — |

**Reglas y casos borde**
- **Exigible**: inscripción `is_billing_primary` activa en el periodo → `fee_plan` vigente en esa división → `base`. Unique `(club, athlete, period)` ⇒ **nunca dos cobros**.
- **Excepciones** (vigentes al `due_date`):
  - `scholarship` (**Becado**): `discount = round(base × pct / 100, 2)`; con 100% el cargo nace `waived` con `amount_due = 0`.
  - `salary` (**Sueldo**): contrato vigente del atleta; `exempt_fee=true` ⇒ `waived`; `false` ⇒ mensualidad completa.
  - `mixed` (**Mixto**): contrato + mensualidad con beca opcional. Ejemplo: Sub-15 con 200 Bs y 50% de beca que cobra sueldo en el Mayor ⇒ cargo de 100 Bs + payable del sueldo.
  - Crear o editar una excepción recalcula los cargos `pending` **sin pagos** de los periodos cubiertos; los que tienen pagos se informan.
- **Pagos**: `SELECT charge FOR UPDATE` → `amount ≤ due − paid` → pago → `amount_paid` + estado → `ledger.record(fee_payment, payment.id)` (el unique parcial impide duplicar). La anulación revierte todo.
- **Sueldos**: payables por contrato y periodo (unique); egreso `salaries`. El staff también puede tener contrato.
- **Libro único**: todo pasa por `ledger.ts`; las transacciones automáticas solo se anulan desde su origen; las manuales cubren premios, capitales, mantenimiento y compras sin lote.
- **Inventario**: lote con `registerExpense` ⇒ egreso `equipment`/`apparel` = `quantity × unitCost` (exige `unitCost`).
- **Transferencias**: `in` ⇒ egreso `transfer_purchase`; `out` ⇒ ingreso `transfer_sale` (+ `closeRosterEntries` ⇒ `transferred_out` y cierre de inscripciones). Monto 0 ⇒ sin transacción.
- **Auspicios**: `once` ⇒ 1 cuota; recurrentes ⇒ hasta `ends_on` (o 12 meses móviles si es abierto, extendidos por el job); recibir una cuota ⇒ ingreso `sponsorship`.
- Una sola moneda por tenant; periodos en la tz del tenant.

**UX**
- **Dashboard**: `KpiCard` (Ingresos, Egresos, Balance neto con color según el signo, Por cobrar, Por pagar), filtros (Mes/Trimestre/Temporada/Rango + división), barras ingresos vs. egresos, donut por categoría, tarjeta "Jugadores excepción" con badges `Becado`/`Sueldo`/`Mixto` que enlaza a la lista filtrada.
- **Mensualidades**: periodo + "Generar cobros del mes" (vista previa: X a crear, Y becados, Z sin plan); tabla con `ExceptionBadge`; "Registrar pago" con el pendiente precargado; en móvil, tarjetas con monto grande y chip de estado.
- **Excepciones**: formulario guiado por tipo con vista previa ("200 Bs − 50% = 100 Bs/mes · Sueldo 1.500 Bs/mes").
- Movimientos: lista cronológica con signo y color, adjunto, enlace al origen en los automáticos.

**Verificación (DoD)**: generación idempotente, atleta en dos divisiones ⇒ 1 cargo, beca 100% ⇒ waived, mixto 50%, recálculo con y sin pagos, sobrepago 409, pago concurrente, anulación ⇒ ledger consistente, EXCLUDE de solapamientos, dashboard = suma del ledger no anulado.

---

### FASE 7 — Módulo Históricos (Historia Deportiva + Historia Clínica), cierre de temporada y endurecimiento final

**Objetivo**: carga ágil de partidos, estadísticas automáticas, historiales oficiales por jugador y entrenador, ficha clínica completa; pulido de PWA y salida a producción.

**Archivos**
- Backend: `src/db/schema/{sports-history,medical}.ts`, `src/modules/sports-history/{callups,lineup,match-staff,events,stats,snapshots}.{routes,service,schemas}.ts`, `src/modules/sports-history/lib/{minutes,aggregate}.ts`, `src/modules/medical/{profile,conditions,injuries,treatments,documents,anthropometrics,summary}.{routes,service,schemas}.ts`, actualizar `seasons.service.ts` (cierre ⇒ snapshots), `athletes.service.ts` (`availability`), elegibles de asistencia = convocados, `src/jobs/maintenance.jobs.ts`, `src/modules/reports/history.reports.ts`, `tests/{callups-lineup,match-events,stats,season-close,medical-access,anthropometrics}.test.ts`.
- Frontend: `src/api/endpoints/{history,medical}.ts`, `src/features/sports-history/{MatchSheetPage,CallupBoard,LineupPitch,FormationPicker,EventQuickBar,EventTimeline,StatsPage,PlayerHistoryPage,StaffHistoryPage,SeasonCertificate}.tsx`, `src/features/sports-history/offline/eventQueue.ts` (IndexedDB), `src/features/medical/{MedicalRecordPage,MedicalProfileCard,InjuryTimeline,InjuryFormDialog,ClearanceDialog,ConditionsList,TreatmentsList,DocumentsGallery,AnthropometricsChart,MeasurementFormDialog}.tsx`, `src/features/reports/HistoryReportTab.tsx`.

**Migraciones**: `0008_sports_history`, `0009_medical`.

**API — Historia Deportiva** (`requireModule('history')`; lectura `history.read`/`competition.read`; escritura `match.events.write` en la división del partido; prefijo `/clubs/:clubId`)

| Método y ruta | Payload | Respuesta | Errores |
|---|---|---|---|
| `GET /matches/:id/sheet` | — | `{match, discipline:{periods, eventTypes, positions, formations, playersOnField, maxCallups, maxSubstitutions}, callups[], lineup, staff[], events[], score}` | — |
| `PUT /matches/:id/callups` | `{athletes:[{athleteId, jerseyNumber?, positionId?, isGuest?}]}` (reemplazo completo) | `{callups, warnings[]}` (`ATHLETE_INJURED`, ...) | 422 `MAX_CALLUPS_EXCEEDED`, 422 `ATHLETE_NOT_ELIGIBLE`, 409 `MATCH_LOCKED` |
| `PUT /matches/:id/lineup` | `{formation, starters:[{athleteId, slotIndex, positionId?}], captainId?}` | 200 | 422 `STARTERS_COUNT_MISMATCH {expected}`, 422 `STARTER_NOT_CALLED_UP` |
| `PUT /matches/:id/staff` | `{staff:[{staffMemberId, staffRoleId}]}` (precarga desde las asignaciones de la división) | 200 | 422 `STAFF_NOT_IN_CLUB` |
| `POST /matches/:id/events` | `{id(uuid cliente), eventTypeId, period, minute, addedMinute?, teamSide, athleteId?, relatedAthleteId?, notes?}` | 201 (200 si el `id` ya existe con el mismo contenido) | 422 `PLAYER_NOT_ON_FIELD`, 422 `SUB_IN_NOT_ON_BENCH`, 422 `MAX_SUBSTITUTIONS_REACHED`, 422 `EVENT_TYPE_NOT_IN_DISCIPLINE`, 409 `EVENT_ID_CONFLICT` |
| `DELETE /match-events/:eventId` | — | 204 (soft delete + recálculo) | 409 `MATCH_LOCKED` |
| `GET /stats/athletes` | `?seasonId&divisionId&competitionId&sort` | tabla agregada | — |
| `GET /athletes/:id/sports-history` | — | `{totals, bySeason[{season, division, competition, matches, starts, minutes, stats}], matchLog[]}` | — |
| `GET /staff/:id/sports-history` | — | `{bySeason[{season, division, role, matches, won, drawn, lost, gf, ga}], matchLog[]}` | — |
| `POST /seasons/:id/close` (extiende la F3) | — | `{snapshots:{athletes, staff}}` | 409 `SEASON_HAS_OPEN_MATCHES` |
| `GET /seasons/:id/snapshots/:subjectType/:subjectId` | — | snapshot oficial | 404 |

**Reglas — deportiva**
- Cantidad de titulares = `players_on_field`; formación de la disciplina.
- Estado en cancha derivado de titulares + eventos ordenados: sustitución ⇒ sale `athleteId` (en cancha) y entra `relatedAthleteId` (en el banco, sin haber salido antes); `removes_player` ⇒ sale sin reemplazo.
- **Minutos**: titular 0 → salida/final; suplente entrada → salida/final; final = `duration_minutes ?? suma(periods.minutes)`. `tracks_minutes=false` o correcciones ⇒ `minutes_override`.
- `athlete_match_stats` se recalcula en la misma transacción de cada evento o resultado; aviso (no bloqueo) si los goles ≠ marcador.
- Cierre de temporada ⇒ `closed`, partidos bloqueados, `season_snapshots` inmutables para cada atleta con participación y cada staff con partidos.

**API — Historia Clínica** (`medical.read`/`medical.write`; antropometría `physical.write`; `requireModule('history')`; prefijo `/clubs/:clubId/athletes/:id`)

| Método y ruta | Payload | Errores |
|---|---|---|
| `GET /medical-summary` | — → `{profile, activeInjuries[], injuryHistory[{injury, treatments[], documents[]}], conditions[], latestMeasurement, measurementsSeries[], alerts[]}` (**auditado**) | 403 |
| `GET/PUT /medical-profile` | `{bloodType?, allergies?, chronicConditions?, currentMedications?, surgeries?, familyHistory?, insuranceInfo?, emergencyContact?, notes?}` | — |
| `GET/POST/PATCH /conditions[/:cid]` | `{name, diagnosedOn, status, resolvedOn?, notes?}` | 400 |
| `GET/POST/PATCH /injuries[/:iid]` | `{occurredOn, context, matchId?, bodyPart, side?, injuryType, diagnosis?, severity, estimatedDaysOut?, expectedReturnOn?, status?}` | 422 `MATCH_NOT_FOR_ATHLETE` |
| `POST /injuries/:iid/clearance` | `{clearedOn, note?}` | 409 `ALREADY_CLEARED`, 400 |
| `GET/POST/PATCH /treatments[/:tid]` | `{injuryId?\|conditionId?, description, startOn, endOn?, professionalStaffId?, notes?}` | 422 `TREATMENT_TARGET_REQUIRED` |
| `GET/POST /medical-documents` · `GET /medical-documents/:docId/url` | `{fileId(medical_document, ready), type, title, studyDate, injuryId?, conditionId?}` | 422 `FILE_NOT_READY` |
| `GET/POST /anthropometrics` · `DELETE /anthropometrics/:mid` | `{measuredOn, heightCm, weightKg, bodyFatPct?, muscleMassKg?, notes?}` | 409 `MEASUREMENT_DATE_EXISTS`, 400 |

**Reglas — clínica**
- `availability` (visible con `roster.read`, sin detalle): `injured` si hay una lesión `active`, `rehab` si está en rehabilitación, si no `available`. Visible en la plantilla, la convocatoria y la asistencia.
- Lectura del resumen o de documentos ⇒ `audit_logs` (`medical.summary.read`, `medical.document.read`).
- IMC como columna generada. Alertas: alergias, variación de peso > 5% entre las 2 últimas mediciones, lesión recurrente (misma zona ≥ 2 veces en 12 meses).

**Reportes "Históricos"**: goleadores, asistencias, minutos, tarjetas; partidos dirigidos por entrenador; con `medical.read`: lesiones por tipo/zona, días de baja, disponibles vs. lesionados por división.

**Endurecimiento y producción**
- PWA: cola offline de eventos (IndexedDB + reintento con el `id` del cliente; badge "3 eventos pendientes"), página offline, toast de actualización, Lighthouse (PWA, accesibilidad ≥ 90).
- Seguridad: revisión de rate limits, helmet/CSP, purga de `oauth_states`, rotación de secretos documentada.
- Operación: guía de backups (`pg_dump` programado + lifecycle de MinIO) en `ARCHITECTURE.md`, `backend-migrate-status`, smoke test post-deploy (`/health`).
- Modo oscuro opcional.

**UX**
- **MatchSheetPage** (móvil primero, para el ayudante de campo): marcador grande, periodo actual y cronómetro manual opcional. Pestañas **Convocatoria** (`CallupBoard`: checkbox, dorsal, badge de disponibilidad, lesionados atenuados con advertencia, contador "18/20"), **Alineación** (`LineupPitch`: cancha SVG con slots; tocar un slot → elegir convocado; banco abajo), **Eventos** (`EventQuickBar`: botones grandes por tipo → grilla de dorsales → minuto precargado → guardar en ≤ 3 taps; `EventTimeline` con íconos y deshacer).
- **PlayerHistoryPage**: KPIs de carrera, tabla por temporada/división/competencia, registro de partidos, "Historial oficial" (`SeasonCertificate` imprimible con el logo del club; PDF desde el navegador).
- **StaffHistoryPage**: temporadas, divisiones, roles, partidos dirigidos, G/E/P y % de efectividad.
- **MedicalRecordPage**: cabecera con alertas (alergias en rojo) y disponibilidad; perfil médico; `InjuryTimeline` (severidad por color, duración real vs. estimada, tratamientos anidados, "Dar alta"); Evolución física (`AnthropometricsChart`: peso, IMC y % de grasa con marcadores de lesiones en el eje); Estudios (`DocumentsGallery` con miniaturas y visor PDF/imagen con zoom). Al registrar una lesión se abre un panel lateral con las lesiones previas de la misma zona y sus tratamientos.

**Verificación (DoD)**: convocatoria (máximo, elegibilidad, advertencia de lesionado), alineación (cantidad, subset), sustituciones válidas e inválidas, minutos (titular sustituido, suplente, roja), idempotencia del evento, agregados por temporada, snapshots al cierre, acceso médico denegado sin permiso y auditado con permiso, IMC generado; e2e de la cola offline (avión → reconexión → sin duplicados); deploy completo con `deploy.sh`.

---

## 9. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Fraude en el check-in | QR estático + **geofence** (haversine) con `accuracy` acotada, unique por dispositivo y sesión, feed con fotos, rate limit por IP; la ubicación puede falsearse (modo incógnito / GPS simulado) y queda documentado como limitación. |
| Fuga entre tenants | `clubContext` obligatorio, 404 para recursos ajenos, tests de aislamiento en cada fase. |
| Carreras en cupos, stock y pagos | `FOR UPDATE` + CHECK/UNIQUE/EXCLUDE en la BD. |
| Migraciones fallidas en el deploy | Advisory lock, `set -e` antes de `up -d`, migraciones inmutables. |
| Presigned URLs con un host interno | Cliente de firma con `S3_PUBLIC_ENDPOINT` + CORS de MinIO. |
| Datos clínicos sensibles | Permisos dedicados, auditoría de lectura, URLs prefirmadas de corta duración. |
| Extensiones de PG sin permiso en el servidor compartido | `IF NOT EXISTS` + instrucción para el DBA en `ARCHITECTURE.md`. |

## 10. Fuera de alcance (MVP)

Notificaciones email/push, pagos en línea, multimoneda, RLS de Postgres, impersonación, importación CSV masiva (candidata post-F7), app nativa, SSE/WebSockets, reapertura de temporadas cerradas, PDF generado en el servidor.

## 11. Protocolo de documentación por fase

Al cerrar cada fase:
1. `bitacora.md`: nueva entrada (fecha, fase, qué se hizo, decisiones, archivos, comandos de verificación ejecutados con su resultado, pendientes).
2. `API_REFERENCE.md`: mover los endpoints de la fase de "Planificado" a "Implementado" con los payloads y errores reales.
3. `ARCHITECTURE.md`: actualizar "Estado de implementación" y agregar ADRs si hubo decisiones nuevas.
4. `PLAN.md`: solo cambia si cambia una decisión (se registra en la bitácora).

---

## 12. Esqueletos de los documentos vivos (crear en el PASO 0)

### 12.1 `ARCHITECTURE.md`

```markdown
# ARCHITECTURE.md — SClub

## 1. Visión general
Plataforma SaaS multitenant y multideporte para la gestión integral de clubes. Backend Node.js/TypeScript (Fastify 5) + PostgreSQL (Drizzle ORM, migraciones SQL versionadas) + MinIO (S3) + Frontend React/TypeScript PWA. Despliegue con Docker Hub + deploy.sh hacia Ubuntu con Nginx/PostgreSQL/MinIO compartidos (red docker `red-interna`).

## 2. Diagrama de despliegue
(copiar el diagrama de PLAN.md §2.1)

## 3. Componentes
- backend-sclub (API REST /api/v1, jobs node-cron)
- frontend-sclub (nginx:alpine, SPA + service worker)
- backend-migrate / backend-seed (profile tools)
- PostgreSQL ≥ 15 (citext, pgcrypto, btree_gist), MinIO (bucket privado), Google OAuth

## 4. Multitenancy y autorización
(resumen de PLAN.md §2.4: niveles PA → tenant owner/admin → club admin → asignaciones por división; requireModule; cupos con FOR UPDATE)

## 5. Flujos de autenticación
### 5.1 Staff con Google (Authorization Code + PKCE, oauth_states, JIT)
### 5.2 Login local + refresh rotativo
### 5.3 Atleta: check-in QR (secuencia)
```mermaid
sequenceDiagram
  participant P as Pantalla sesión (staff)
  participant A as Teléfono atleta
  participant API as backend
  participant G as Google
  P->>API: GET /live (cada 3 s) → QR firmado (slot)
  A->>API: GET /public/attendance/checkin?t=token
  API->>API: valida HMAC/slot, sesión open, guarda scanAt + deviceHash en oauth_state
  API-->>A: 302 Google (select_account)
  A->>G: elige cuenta
  G-->>API: callback code+state
  API->>API: verifica id_token, atleta elegible, device único → present/late
  API-->>A: 302 /a/result?r=...
```
### 5.4 Atleta: justificación (public token)

## 6. Almacenamiento de archivos
(presign → PUT directo → confirm; claves por tenant/club/purpose; dos clientes S3)

## 7. Jobs programados
(lista PLAN.md §2.7, advisory locks, idempotencia)

## 8. Migraciones y despliegue
(PLAN.md §6; nota DBA sobre extensiones)

## 9. Decisiones de arquitectura (ADR)
| ID | Fecha | Decisión | Estado |
|----|-------|----------|--------|
| D1–D14 | 2026-11-28 | Ver PLAN.md §1 | Propuestas (pendiente de confirmación) |

## 10. Estado de implementación
| Fase | Alcance | Estado | Fecha |
|------|---------|--------|-------|
| 1 | Fundaciones, Auth, Platform Admin | Pendiente | — |
| 2 | Clubes, módulos/cupos, personal, archivos, contexto | Pendiente | — |
| 3 | Plantillas + Temporadas/Competencias | Pendiente | — |
| 4 | Inventario + Reportes Base | Pendiente | — |
| 5 | Asistencia | Pendiente | — |
| 6 | Finanzas | Pendiente | — |
| 7 | Históricos + endurecimiento | Pendiente | — |

## 11. Operación
(backups pg_dump + MinIO, rotación de secretos, smoke tests — se completa en la Fase 7)
```

### 12.2 `API_REFERENCE.md`

```markdown
# API_REFERENCE.md — SClub API v1

> Documento vivo. Cada endpoint pasa de "Planificado (Fase N)" a "Implementado" al cerrar su fase, con payloads y errores reales.

## Convenciones
- Base: `${API_PUBLIC_URL}/api/v1` · JSON camelCase · fechas ISO 8601 · dinero string decimal ("200.00")
- Auth: `Authorization: Bearer <accessToken>`; refresh en cookie httpOnly (`/api/v1/auth`)
- Listas: `?page&pageSize` → `{ data, meta: { page, pageSize, total } }`
- Error: `{ "error": { "code", "message", "details?", "requestId" } }`

## Códigos de error globales
| HTTP | code | Significado |
|------|------|-------------|
| 400 | VALIDATION_ERROR | Payload/query inválido (details.issues) |
| 401 | UNAUTHENTICATED | Falta o expiró el token |
| 403 | FORBIDDEN | Sin permiso |
| 403 | MODULE_NOT_ENABLED | El módulo no está activo en el club |
| 403 | TENANT_SUSPENDED | Tenant suspendido |
| 403 | PASSWORD_CHANGE_REQUIRED | Debe cambiar la contraseña |
| 404 | NOT_FOUND | No existe o pertenece a otro tenant |
| 409 | QUOTA_CLUBS_EXCEEDED / QUOTA_MODULES_EXCEEDED / QUOTA_BELOW_USAGE | Cupos comerciales (details: limit, used) |
| 429 | RATE_LIMITED | Demasiadas solicitudes |

## Endpoints
### Fase 1 — Auth / Platform  ·  Estado: Planificado
| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| GET | /health | — | Estado del servicio |
| POST | /auth/login | — | Login local |
| POST | /auth/refresh | cookie | Rota el refresh y emite un access token |
| POST | /auth/logout | cookie | Cierra la sesión |
| GET | /auth/google/start | — | Inicia Google OAuth |
| GET | /auth/google/callback | — | Callback único (staff/checkin/absence) |
| POST | /auth/password | Bearer | Cambia la contraseña |
| GET | /me | Bearer | Usuario y membresías |
| GET/POST | /platform/tenants | PA | Listar / crear tenant con cupos |
| GET/PATCH | /platform/tenants/:id | PA | Detalle / editar cupos |
| POST | /platform/tenants/:id/admins | PA | Agregar owner/admin |
| POST | /platform/users/:id/reset-password | PA | Contraseña temporal |

### Fase 2 — Clubes, módulos, personal, archivos · Estado: Planificado
(listar las rutas de PLAN.md §8 Fase 2)
### Fase 3 — Plantillas y Competencias · Estado: Planificado
### Fase 4 — Inventario y Reportes Base · Estado: Planificado
### Fase 5 — Asistencia (gestión + pública) · Estado: Planificado
### Fase 6 — Finanzas · Estado: Planificado
### Fase 7 — Históricos (deportiva + clínica) · Estado: Implementado (base) + extensión Salud y Progreso 2026-12-08

## Plantilla por endpoint (al implementar)
#### `METHOD /ruta`
- Permiso / módulo:
- Request: (ejemplo JSON)
- 2xx: (ejemplo JSON)
- Errores: tabla code → causa
```

### 12.3 `bitacora.md`

```markdown
# Bitácora — SClub

> Una entrada por sesión de trabajo. Formato: fecha · fase · resumen · decisiones · archivos · verificación · pendientes.

## 2026-11-28 · Planificación (pre-Fase 1)
- **Resumen**: definición de la arquitectura, estructura de carpetas, modelo de datos Drizzle completo y plan de las Fases 1–7.
- **Contexto revisado**: `deploy.sh` (Farmasnt: Prisma, valores hardcodeados), `farmaSNT/docker-compose*.yml` y Dockerfiles (red externa `red-interna`, profile `tools`, Postgres/MinIO/Nginx compartidos).
- **Decisiones**: D1–D14 (PLAN.md §1) — Fastify, BD compartida con tenant_id, Base no cuenta en el cupo de módulos, 409 para cupos, polling para el live, nginx:alpine para el frontend, deploy.env sin hardcoding.
- **Archivos**: PLAN.md, ARCHITECTURE.md, API_REFERENCE.md, bitacora.md.
- **Verificación**: n/a (sin código).
- **Pendientes**: confirmación del usuario de las decisiones D1–D14 y autorización para iniciar la Fase 1.
```
