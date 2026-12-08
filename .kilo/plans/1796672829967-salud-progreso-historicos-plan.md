# Salud y Progreso (Históricos) — Plan de implementación

## Objetivo
Agregar al módulo `history` una vista principal **Salud y Progreso** (seguimiento por jugador) y acceso rápido editable desde **Plantilla**, con resumen deportivo + salud + progreso, y reflejarlo en Reportes con drill-down al detalle individual.

## Estado actual (base)
- Frontend: `frontend/src/router.tsx` (ruta `/medical/:aid`), `frontend/src/components/layout/AppShell.tsx` (nav), `frontend/src/features/roster/RosterPage.tsx` (acciones por jugador en cuadrante), `frontend/src/features/medical/MedicalPage.tsx` (básico), `frontend/src/features/reports/ReportsPage.tsx` (tab `history`), `frontend/src/api/endpoints/medical.ts`, `frontend/src/api/endpoints/history.ts`.
- Backend: `backend/src/modules/medical/medical.routes.ts` (profile/conditions/injuries/anthropometrics/summary), `backend/src/modules/sports-history/sports-history.routes.ts` (sheet/stats), `backend/src/modules/reports/history.reports.ts` (`injuries`, `availability`, stats), `backend/src/modules/reports/registry.ts`.
- DB: `backend/src/db/schema/medical.ts` (`medical_profiles`, `medical_conditions`, `injuries`, `treatments`, `medical_documents`, `anthropometrics`), `backend/src/db/schema/sports-history.ts` (`athlete_match_stats`), `backend/src/db/schema/people.ts` (`athletes.status` admin activo/inactivo).

## Decisiones confirmadas
- Pantalla nueva `Salud y Progreso` como principal + acceso desde Plantilla.
- En Plantilla, emoji/ícono de estadísticas en el cuadrante **abajo-izquierda** (hoy libre). Abre modal **editable** con Corazón/Cronómetro + datos deportivos.
- El botón se habilita solo cuando el club tiene módulo `history` habilitado y el usuario tiene permisos requeridos (ver Permisos).

## UX / Flujos

### 1) Pantalla principal `Salud y Progreso`
- Ruta: `/health-progress` (nueva). Nav: item “Salud y Progreso” (o dentro de Históricos) visible solo si `clubModules` incluye `history`.
- Filtros: usa contexto club/división existente; buscador por nombre/CI/dorsal; filtro disponibilidad (`disponible/lesionado/rehab`).
- Lista/cards por jugador (foto, nombre, edad, dorsal, división/categorías): botón **Corazón** y botón **Cronómetro**.
- Deep-link: `/health-progress?athleteId=<id>&tab=health|performance` para drill-down desde Reportes/Plantilla.

### 2) Plantilla (acceso rápido)
- `frontend/src/features/roster/RosterPage.tsx`: agregar botón abajo-izquierda del grid de acciones (hoy `div` vacío). Ícono sugerido: `BarChart3`/`Activity` (o emoji 📊 si se prefiere; usar ícono Lucide por consistencia). Mismo tamaño/estilo de acción.
- Habilitación: `clubCtx.modules.includes('history')` (o flag equivalente desde `useMeContext`) y permiso lectura (`medical.read` o `physical.read`/`history.read` según bloque). Si no hay módulo, no renderizar (o deshabilitado con tooltip “Módulo Históricos no habilitado”).
- Click abre `AthleteStatsModal` (editable): resumen deportivo + tabs/acciones Corazón y Cronómetro (mismos componentes que la pantalla principal).

### 3) Modal Corazón (Salud) — editable
Tabs: `Datos de salud` | `Lesión` | `Historia clínica`.
- **Datos de salud** (form por medición, snapshot por fecha):
  - Campos: fecha medición, talla cm, peso kg, % grasa corporal, IMC (auto-calculado `kg/m²`), FC reposo (lpm), FC post-esfuerzo/recuperación (lpm, opcional), presión arterial (sis/dia, opcional), perímetro cintura cm (opcional), notas.
  - Primera vez: placeholders + rango de referencia según edad/sexo (y talla/peso cuando aplique), etiqueta “Referencia orientativa”.
  - Siguientes: precarga últimos valores, muestra “Última medición: <fecha>” y últimos 3 registros por métrica.
  - Guardar: crea registro (no sobreescribe). Respuesta incluye `summary` con deltas vs medición anterior (↑/↓/=): peso, IMC, % grasa, FC reposo (indicar impacto en resistencia: FC reposo menor/mejor tendencia), alertas suaves fuera de rango.
- **Lesión**:
  - Estado actual (derivado): Disponible / Lesionado / Rehabilitación.
  - Acción “Reportar lesión / Cambiar estado a Lesionado”: crea lesión `status=active` (o `rehab`) y registra contexto/fecha; la disponibilidad pasa a Lesionado/Rehab automáticamente.
  - Alta de lesión: tipo (dropdown común por disciplina + “Agregar nueva”), zona corporal, lado, severidad, contexto (entrenamiento/partido/otro), fecha, días estimados baja, retorno esperado/real, diagnóstico/notas, fotos/adjuntos (upload S3 `medical_document`/`injury_photo`).
  - Historial de lesiones pasadas: lista con estado, cerrar/alta médica (`clearedOn`, `status=cleared`).
- **Historia clínica**:
  - Timeline combinado (mediciones, lesiones, condiciones, documentos) ordenado por fecha desc; filtros por tipo.

### 4) Modal Cronómetro (Progreso físico) — editable
Tabs: `Rendimiento físico` | `Progreso`.
- **Rendimiento físico** (sesión de test):
  - Campos core (fútbol, configurables): sprint 30m/50m/100m (s), 2km/5km/10km (mm:ss), salto bilateral cm, salto pie izq cm, salto der cm, agility/YoYo opcional.
  - Potencia/pliometría (multiselect de métricas): sentadilla/cargada/salto con carga, press, etc. Cada métrica define unidad y modo de evaluación: peso (kg), repeticiones, tiempo (s), velocidad ejecución (m/s), potencia (W) opcional.
  - Entrenador puede “Agregar métrica” (nombre, unidad, mejor=mayor|menor, campos capturados: valor principal + opcional peso/reps/tiempo/velocidad, disciplina/club scope).
  - Contexto de sesión: `preseason|regular|offseason` (pretemporada/temporada regular/descanso).
  - Primera vez: muestra rango de referencia por edad/sexo; siguientes: última fecha + últimos 3 valores por campo.
  - Guardar: persiste tests seleccionados; devuelve resumen por métrica (evolución/mantenimiento/involución, % delta, y lectura según contexto: p.ej. caída leve en descanso = esperable; caída en regular = atención).
- **Progreso**:
  - Gráficas/sparklines por métrica (últimos N), tabla últimos 3, mejor marca, tendencia.

### 5) Modal resumen en Plantilla (punto de entrada)
- Muestra: **Deportivo** (minutos jugados, goles, asistencias, convocatorias, titular/suplente, tarjetas, categorías/divisiones en que participa) desde `athlete_match_stats` + roster/divisiones.
- Muestra: **Salud** (disponibilidad, última lesión/estado, última medición clave).
- Muestra: **Progreso** (últimos tests clave y tendencia).
- Botones: “Abrir Datos de salud” / “Abrir Lesión/Historia clínica” / “Abrir Rendimiento” / “Abrir Progreso” (abren los modales editables correspondientes). Todos editables desde aquí.

## Modelo de datos (migración nueva, p.ej. `0018_health_progress.sql`)
No modificar migraciones aplicadas.
- `health_measurements` (nueva, snapshot): id, tenant_id, athlete_id, measured_on, height_cm, weight_kg, body_fat_pct, bmi (numeric calculado o derivado en API), resting_hr_bpm, recovery_hr_bpm, systolic_bp, diastolic_bp, waist_cm, notes, recorded_by, timestamps. Índice `(athlete_id, measured_on desc)`.
- `injuries` (extender): `notes`, `photo_file_ids uuid[]`/tabla `injury_attachments(injury_id,file_id)`, `custom_name`, `catalog_key`, `reported_in_match_id` ya existe como `match_id`; mantener compatibilidad. Añadir `cleared_notes`.
- `injury_catalog` (nueva): id, tenant_id nullable/club_id/discipline_id, code, name, body_part, default_severity, is_active. Semillas por disciplina fútbol.
- `performance_metric_definitions` (nueva): id, tenant/club scope, key, name, unit, direction (`higher_better`|`lower_better`), category (`speed|endurance|jump|power|plyometrics|agility|custom`), capture_fields jsonb (value/weight/reps/time_ms/velocity), is_system, active.
- `performance_tests` (nueva): id, tenant_id, athlete_id, metric_key/metric_id, measured_on, context (`preseason|regular|offseason`), value_numeric, secondary_value (peso/reps/velocidad), unit, notes, recorded_by. Índice `(athlete_id, metric_key, measured_on desc)`.
- Reusar `medical_profiles`, `medical_conditions`, `medical_documents`. `anthropometrics` existente: mantener por compatibilidad; nueva UI usa `health_measurements` (o migrar/leer ambas).

## API (backend)
- `GET /clubs/:clubId/athletes/:aid/health/measurements` + `POST` (devuelve medición + `summary` deltas/rangos).
- `GET/POST/PATCH /clubs/:clubId/athletes/:aid/health/injuries` (PATCH para estado/alta médica; soporta fotos).
- `GET /clubs/:clubId/athletes/:aid/health/history` (timeline combinado).
- `GET /clubs/:clubId/health/catalog/injuries?disciplineId=`
- `GET/POST /clubs/:clubId/health/metrics` (catálogo métricas, incluye custom).
- `GET/POST /clubs/:clubId/athletes/:aid/performance/tests` (batch por sesión; devuelve resumen evolución/contexto).
- `GET /clubs/:clubId/athletes/:aid/performance/progress?metricKeys=`
- `GET /clubs/:clubId/athletes/:aid/sports-summary` (deportivo agregado para modal Plantilla).
- Permisos: lectura `medical.read`/`history.read`; escritura salud/lesiones `medical.write`; rendimiento `physical.write` (agregar `physical.read` si se separa lectura). Mantener `requireModule('history')`.

## Cálculo de resumen (guardar)
- IMC = peso / (talla_m²). Delta = actual - anterior.
- Tendencia: comparar últimos 3 (regresión lineal simple o dirección promedio) => `mejora|mantiene|empeora`.
- FC reposo: bajar = mejora de eficiencia/resistencia (orientativo); subir sostenido = alerta.
- Rendimiento: según `direction` de métrica (`lower_better` para tiempos, `higher_better` para saltos/peso/velocidad).
- Contexto: `preseason` espera mejora; `regular` mejora/mantenimiento; `offseason` mantenimiento/leve caída tolerable. Mensaje explícito “orientativo, no diagnóstico”.

## Rangos de referencia iniciales (semilla orientativa, fútbol; configurable)
Mostrar por edad/sexo; usar como placeholder/rango, no como diagnóstico.

| Métrica | U13 (11-13) | U15 (14-15) | U17 (16-17) | U20/Senior (18+) | Notas |
|---|---:|---:|---:|---:|---|
| FC reposo (lpm) | 60-85 | 58-82 | 55-78 | 50-75 | Entrenado menor; tendencia baja = mejor resistencia |
| % grasa varón | 12-20% | 10-18% | 10-18% | 10-18% | Mujer: +6-10 pp aprox. |
| % grasa mujer | 18-28% | 18-27% | 17-26% | 18-28% | Orientativo |
| IMC | 17-22 | 18-23 | 19-24 | 19-25 | Interpretar con masa muscular |
| Sprint 30m (s) | 5.2-4.8 | 4.9-4.5 | 4.6-4.2 | 4.4-4.0 | Mujer: +0.2-0.4 s |
| Sprint 50m (s) | 7.8-7.1 | 7.2-6.6 | 6.8-6.2 | 6.5-5.9 | Mujer: +0.3-0.5 s |
| Sprint 100m (s) | - | 14.5-13.2 | 13.8-12.5 | 13.2-11.8 | Amateur campo |
| 2 km (mm:ss) | 11:00-9:30 | 10:30-9:00 | 9:30-8:15 | 9:00-7:30 | Mujer: +0:45-1:30 |
| 5 km (mm:ss) | - | 26:00-22:00 | 24:00-20:00 | 23:00-18:30 | Opcional según posición |
| 10 km (mm:ss) | - | - | - | 50:00-40:00 | Opcional |
| Salto CMJ bilateral (cm) | 24-34 | 28-40 | 35-50 | 40-60 | Mujer: -8-12 cm |
| Salto unipodal (cm) | 18-28 | 20-32 | 25-40 | 28-48 | ~70-85% del bilateral |

Lesiones comunes fútbol (catálogo inicial): esguince tobillo, distensión isquiotibial, distensión cuádriceps, contusión, tendinopatía rotuliana, pubalgia, lesión gemelo, esguince rodilla (LCA/LCL/MCL), fascitis plantar, lumbalgia, conmoción, fractura, sobrecarga, “Agregar nueva”.

## Reportes (división -> individual)
- Extender `backend/src/modules/reports/history.reports.ts` con kinds: `health` (última medición, peso, IMC, %grasa, FC reposo, disponibilidad), `performance` (métrica seleccionada: último, mejor, tendencia), ampliar `injuries/availability` con días baja/fecha retorno.
- Frontend `ReportsPage.tsx`: agregar opciones de reporte; en filas con `athleteId` incluir acción/link “Ver detalle” -> `/health-progress?athleteId=...` (misma vista individual).
- CSV: incluir columnas nuevas por kind.

## Permisos / gating
- Módulo: `history` (existente). UI oculta/deshabilita sin módulo.
- Permisos: `medical.read` para ver salud/lesiones, `medical.write` para guardar; `physical.write` (y `physical.read` si se agrega) para rendimiento. Resumen deportivo usa `history.read`/stats existentes.
- Plantilla: botón visible solo si módulo `history` activo; acciones internas se habilitan por permiso.

## Archivos previstos (implementación)
- DB: `backend/drizzle/migrations/0018_health_progress.sql`, `backend/src/db/schema/medical.ts` (o `health-progress.ts`), `backend/src/db/schema/enums.ts`, `backend/src/db/schema/relations.ts`, `backend/src/db/schema/index.ts`.
- Backend: `backend/src/modules/medical/medical.routes.ts` (extender) o `backend/src/modules/health-progress/health-progress.routes.ts`, `backend/src/app.ts` (registro si nuevo módulo), `backend/src/modules/reports/history.reports.ts`, `backend/src/modules/reports/registry.ts` (si aplica).
- Frontend: `frontend/src/features/health-progress/HealthProgressPage.tsx`, `frontend/src/features/health-progress/HealthModal.tsx`, `frontend/src/features/health-progress/PerformanceModal.tsx`, `frontend/src/features/health-progress/AthleteStatsModal.tsx`, `frontend/src/api/endpoints/health.ts`, `frontend/src/features/roster/RosterPage.tsx`, `frontend/src/features/reports/ReportsPage.tsx`, `frontend/src/router.tsx`, `frontend/src/components/layout/AppShell.tsx`.
- Docs: `API_REFERENCE.md`, `ARCHITECTURE.md`, `PLAN.md`, `bitacora.md`.

## Validación
- Backend: `cd backend; npx tsc --noEmit`.
- Frontend: `cd frontend; npm run build`.
- Manual: primera medición (placeholders/rangos), segunda medición (deltas/resumen), lesión activa cambia disponibilidad, foto adjunta, métrica custom + multiselect, contexto pretemporada/regular/descanso, reporte división + drill-down a `/health-progress?athleteId=...`, botón Plantilla oculto sin módulo `history`.

## Riesgos / notas
- No confundir `athletes.status` (admin) con disponibilidad médica (derivada de lesiones activas/rehab).
- Referencias son orientativas y configurables; no emitir diagnóstico médico.
- Mantener compatibilidad con `anthropometrics`/`medical_documents` existentes.
- Fotos: reutilizar flujo S3/files existente (`purpose` médico/lesión) con control de permisos.