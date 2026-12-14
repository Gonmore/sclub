# Usuarios Seed — SClub

> Credenciales creadas por el seed demo. **Cambiar en producción** después del primer acceso.

## Cómo sembrar
En el `.env` del servidor:
```dotenv
RUN_SEED_ON_DEPLOY=1
SEED_DEMO_DATA=1
```
Luego `./deploy.sh` (corre `backend-seed`, idempotente).

## Plataforma
| Rol | Email | Contraseña |
|-----|-------|-----------|
| Platform Admin | admin@supernovatel.com | Admin123! |

## Tenant Demo (slug `demo` / club `demo-fc`)
| Rol | Email | Contraseña | Notas |
|-----|-------|-----------|-------|
| Tenant Owner | demo@sclub.test | Demo123! | Todo el tenant |
| Tenant Admin | admin@sclub.test | Admin123! | Todo el tenant |
| Member | member@sclub.test | Member123! | Sin permisos de gestión |
| DT (Director Técnico) | dt@sclub.test | Dt123! | Permisos por división (Sub-15) |
| Médica | med@sclub.test | Med123! | medical.read/write |
| Tesorería | treasury@sclub.test | Treas123! | finance.read/write |

## Datos incluidos
- Divisiones: **Sub-15** (de paga), **Sub-19** y **Mayor**.
- Plantilla: **15 jugadores por división** (45 en total) con roster, dorsales y estado activo.
- Staff con asignaciones (DT, médica, tesorería).
- Finanzas: plan de cuota para Sub-15; cobro pagado; **10 contratos de sueldo en Mayor** y **4 en Sub-19**; **5 excepciones** en Sub-15 (3 media beca, 1 beca total, 1 beca 25%); auspicio, transferencia y gasto manual.
- Inventario: categorías Material/Gym/Indumentaria/Otros con ítems (25 uniformes titular, 25 alternativo, 15 deportivos asignados, 20 balones con 4 en mantenimiento, pesas, conos, vallas, escaleras, botiquín, silbatos) y un préstamo abierto.
- Asistencia: sesión abierta y sesión cerrada con registros.
- Competencia **Liga Clausura 2026** (Sub-15, 10 equipos, 18 jornadas ida/vuelta): **6 jornadas finalizadas** con convocatoria, alineación, sustituciones, eventos y estadísticas por jugador; jornada 7 en vivo y resto programada.
- Historia médica: perfil, condición crónica, lesión curada y antropometría para un jugador.
- El seed es idempotente: no duplica datos si se vuelve a ejecutar.

## Acceso
- Frontend: `https://sclub.supernovatel.com/login`
- Platform Admin: menú **Tenants** → **Crear tenant**.
- Tenant Admin: seleccionar tenant/club en la barra de contexto; botones de creación en cada módulo.