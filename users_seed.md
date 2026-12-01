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
Divisiones (Sub-15, Mayor), 3 atletas + roster, staff con asignaciones, temporada 2026, competencia Liga 2026, partido con convocatoria/eventos/stats/snapshot, 2 sesiones de asistencia (open + closed con registros), inventario con préstamo, finanzas (cobro pagado, sueldo, auspicio, transferencia, gasto manual), historia clínica (perfil, condición, lesión curada, antropometría).

## Acceso
- Frontend: `https://sclub.supernovatel.com/login`
- Platform Admin: menú **Tenants** → **Crear tenant**.
- Tenant Admin: seleccionar tenant/club en la barra de contexto; botones de creación en cada módulo.