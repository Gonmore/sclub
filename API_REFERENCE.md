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
| 401 | INVALID_CREDENTIALS | Credenciales inválidas |
| 401 | REFRESH_INVALID | Refresh inválido/expirado/reutilizado |
| 403 | FORBIDDEN | Sin permiso |
| 403 | USER_DISABLED | Usuario deshabilitado |
| 403 | MODULE_NOT_ENABLED | El módulo no está activo en el club |
| 403 | TENANT_SUSPENDED | Tenant suspendido |
| 403 | PASSWORD_CHANGE_REQUIRED | Debe cambiar la contraseña |
| 404 | NOT_FOUND | No existe o pertenece a otro tenant |
| 409 | SLUG_TAKEN / ALREADY_MEMBER | Conflicto de unicidad/membresía |
| 409 | QUOTA_CLUBS_EXCEEDED / QUOTA_MODULES_EXCEEDED / QUOTA_BELOW_USAGE | Cupos comerciales (details: limit, used) |
| 429 | RATE_LIMITED | Demasiadas solicitudes |

## Endpoints

### Fase 1 — Auth / Platform  ·  Estado: Implementado (Fase 1 cerrada 2026-11-30; tests 7 passed | 1 skipped)
| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| GET | /health | — | Estado del servicio (`{status,db,version}`) |
| POST | /auth/login | — | Login local. Body `{email,password}`. 200 `{accessToken,expiresIn,user}` + cookie refresh |
| POST | /auth/refresh | cookie | Rota refresh y emite access. 200 `{accessToken,expiresIn}` |
| POST | /auth/logout | cookie | Revoca refresh actual. 204 |
| GET | /auth/google/start | — | `?returnTo=` relativo. 302 a Google (si configurado) |
| GET | /auth/google/callback | — | Callback staff. 302 a `${WEB_ORIGIN}/auth/callback?status=ok|error&...` |
| POST | /auth/password | Bearer | `{currentPassword?,newPassword}`. 204 |
| GET | /me | Bearer | Usuario y membresías activas |
| GET | /platform/tenants | PA | `?search&status&page&pageSize` |
| POST | /platform/tenants | PA | Crea tenant con cupos y owner |
| GET | /platform/tenants/:id | PA | Detalle + usage/admins |
| PATCH | /platform/tenants/:id | PA | Edita tenant/cupos/estado |
| POST | /platform/tenants/:id/admins | PA | Agrega owner/admin |
| POST | /platform/users/:id/reset-password | PA | Contraseña temporal + `mustChangePassword=true` |

### Fase 2 — Clubes, módulos, personal, archivos · Estado: Implementado (Fase 2 cerrada 2026-11-30; 17 tests)
- `GET /disciplines`, `GET /disciplines/:id`, `POST /tenants/:tenantId/disciplines`
- `GET/POST /tenants/:tenantId/clubs`, `PATCH /clubs/:clubId`, `POST /clubs/:clubId/archive|restore`
- `GET/PUT/DELETE /clubs/:clubId/modules[/:code]` (cupos 409)
- `GET/POST/PATCH/DELETE /clubs/:clubId/divisions[/:id]`, `POST /clubs/:clubId/divisions/:id/activate`, `GET/POST/PATCH /clubs/:clubId/venues[/:id]`
- `GET/POST/PATCH/DELETE /tenants/:tenantId/staff-roles[/:id]`, `GET/POST/PATCH /clubs/:clubId/staff[/:id]`, `POST .../deactivate`, `POST .../assignments`, `PATCH .../assignments/:aid`
- `POST /files/presign`, `POST /files/:id/confirm`, `GET /files/:id/url`
- `GET/POST/PATCH /tenants/:tenantId/members[/:id]`, `GET /me/context`
### Fase 3 — Plantillas y Competencias · Estado: Implementado (Fase 3 cerrada 2026-11-30; 32 tests)
- `GET/POST /clubs/:clubId/athletes`, `GET/PATCH /clubs/:clubId/athletes/:id`, `GET /athletes/lookup`, `POST /athletes/:id/roster` (valida división del club, año de nacimiento y rama/sexo; `allowOutOfCategory`), `PATCH /roster-entries/:rid`, `GET/POST /athletes/:id/guardians`
- `GET/POST/PATCH /clubs/:clubId/seasons[/:id]`, `POST /seasons/:id/activate|close`
- `GET/POST/PATCH/DELETE /clubs/:clubId/opponents[/:id]` (`logoFileId` soportado)
- `GET/POST/PATCH /clubs/:clubId/competitions[/:id]`, `POST /competitions/:id/fixtures/generate` (`replace`), `POST /competitions/:id/rivals[/copy|:teamId/relegate|promote]`, `POST /competitions/:id/matchdays/:md/status` (completed/in_progress/pending)
- `GET /clubs/:clubId/competitions/:id` (detalle con stages/teams, config premios/descensos, `prev_position`, logo de rival)
- `GET /clubs/:clubId/matches`, `POST /competitions/:id/matches`, `PATCH /matches/:mid`, `POST /matches/:mid/result|status`
- `GET /competitions/:id/standings`, `GET /competitions/:id/bracket`
### Fase 4 — Inventario y Reportes Base · Estado: Implementado (Fase 4 cerrada 2026-11-30; 38 tests)
- `GET/POST /clubs/:clubId/inventory/categories`
- `GET/POST/PATCH /clubs/:clubId/inventory/items[/:id]`
- `POST /inventory/items/:id/lots|write-offs|loans|permanent-deliveries|adjustments|maintenance`, `POST /inventory/loans/:lid/returns`, `POST /inventory/bulk-deliveries`
- `GET /inventory/movements`, `GET /inventory/loans?status=open|overdue|returned`
- `GET /clubs/:clubId/reports/tabs`, `GET /reports/base/:tab?format=csv`
### Fase 5 — Asistencia (gestión + pública) · Estado: Implementado (Fase 5 cerrada 2026-11-30; 44 tests; QR estático + ubicación)
- Gestión: `GET/POST/PATCH /clubs/:clubId/attendance/schedules[/:id]`, `POST .../schedules/:id/deactivate`, `GET/POST .../attendance/sessions[/:id]`, `POST .../sessions/:id/open|close|cancel`, `GET .../sessions/:id/live|records`, `PUT .../sessions/:id/records/:athleteId`, `POST .../sessions/:id/records/bulk`, `GET .../attendance/requests`, `POST .../requests/:id/approve|reject`, `GET .../attendance/justify-link`.
- Pública (QR estático, sin token): `GET /public/attendance/checkin`, `GET /auth/google/callback` (`attendance_checkin`), `POST /public/attendance/locate` (`{lat,lng,accuracy}`), `GET /public/attendance/result?r=`.
- Justificación: `GET /public/absence/start?c=`, callback `absence_request`, `GET /public/absence/context`, `POST /public/absence/files/presign|confirm`, `POST /public/absence/requests`.
- Reporte: `GET /clubs/:clubId/reports/attendance?from&to&divisionId&eventType` (por sesiones, CSV).
- **Asociación atleta↔Google**: por **email** (`athletes.email` = email de la cuenta Google). No se almacena `google_sub` del atleta; el callback `attendance_checkin` resuelve el atleta por email en el tenant. Un atleta sin email no puede hacer check-in (marcación manual).
### Fase 6 — Finanzas · Estado: Implementado (Fase 6 cerrada 2026-11-30; 49 tests)
- `GET /clubs/:clubId/finance/categories`, `GET/POST /finance/fee-plans`, `GET/POST /finance/exceptions`
- `POST /finance/fee-charges/generate`, `GET /finance/fee-charges`, `POST /finance/fee-charges/:id/payments`
- `GET /finance/transactions`, `GET /finance/dashboard`, `POST /finance/transfers`, `GET /finance/sponsorships`
- `GET /clubs/:clubId/reports/finance?from&to&groupBy=category&format=csv`
### Fase 7 — Históricos (deportiva + clínica) · Estado: Implementado (Fase 7 cerrada 2026-12-01; tests 3; build front OK)
- `GET /clubs/:clubId/matches/:id/sheet`, `PUT .../callups`, `POST .../events`, `DELETE .../events/:eid`, `GET /athletes/:aid/history`, `POST /seasons/:sid/snapshots`
- `GET/PUT /clubs/:clubId/athletes/:aid/medical/profile`, `.../conditions`, `.../injuries`, `.../documents`, `.../anthropometrics`, `.../summary`
- `GET /clubs/:clubId/reports/history?kind=scorers|assists|minutes|cards|staff|injuries|availability|health|performance&seasonId&divisionId&from&to&format=csv` (filas de atleta incluyen `athleteId` al final para drill-down)

### Extensión Salud y Progreso (módulo history) · Estado: Implementado (2026-12-08)
- `GET /clubs/:clubId/health/athletes-overview?divisionId&search` — lista por jugador (disponibilidad derivada de lesión activa/rehab, última medición).
- `GET /clubs/:clubId/health/catalog/injuries` · `GET/POST /clubs/:clubId/health/metrics` (métricas personalizadas por club).
- `GET/POST /clubs/:clubId/athletes/:aid/health/measurements` — medición snapshot (IMC calculado); POST devuelve `summary` con deltas/referencias orientativas.
- `GET/POST /clubs/:clubId/athletes/:aid/health/injuries` · `PATCH /clubs/:clubId/athletes/:aid/health/injuries/:injuryId` (estado/alta, notas; adjuntos por `fileIds`).
- `GET /clubs/:clubId/athletes/:aid/health/history` — timeline combinado (mediciones, lesiones, condiciones, documentos).
- `GET/POST /clubs/:clubId/athletes/:aid/performance/tests` — batch por sesión (`preseason|regular|offseason`); POST devuelve resumen tendencia/contexto.
- `GET /clubs/:clubId/athletes/:aid/performance/progress?metricKeys=` · `GET /clubs/:clubId/athletes/:aid/sports-summary`.
- Permisos: lecturas gated por módulo `history`; escrituras salud `medical.write`, rendimiento/métricas `physical.write`.

### Extensión Objetivos de imágenes/documentación · Estado: Implementado
- GET /clubs/:clubId/photo-objectives?divisionId&scope&athleteId — lista objetivos con progreso (current/target; para scope athlete: completedAthletes/totalAthletes).
- POST /clubs/:clubId/photo-objectives — crea objetivo (scope club/division/athlete, kind image/document, code, name, targetCount).
- PATCH /clubs/:clubId/photo-objectives/:id, DELETE .../:id (soft).
- POST /clubs/:clubId/photo-objectives/:id/files — vincula un archivo ready (ileId, thleteId?).
- DELETE /clubs/:clubId/photo-objectives/:id/files/:fileId.
- Propósitos de archivo nuevos: club_photo, division_photo, thlete_photo_extra, thlete_document.
