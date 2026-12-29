export const PERMISSIONS = {
  'club.manage': 'Gestionar el club (ajustes, divisiones, sedes)',
  'roster.read': 'Ver plantilla y atletas',
  'roster.write': 'Crear y editar atletas e inscripciones',
  'staff.read': 'Ver personal',
  'staff.write': 'Crear y editar personal y asignaciones',
  'competition.read': 'Ver temporadas y competencias',
  'competition.write': 'Crear y editar temporadas y competencias',
  'match.events.write': 'Registrar eventos de partido',
  'inventory.read': 'Ver inventario',
  'inventory.write': 'Operar inventario',
  'attendance.read': 'Ver asistencia',
  'attendance.manage': 'Gestionar asistencia',
  'finance.read': 'Ver finanzas',
  'finance.write': 'Operar finanzas',
  'history.read': 'Ver históricos',
  'medical.read': 'Ver historia clínica',
  'medical.write': 'Editar historia clínica',
  'physical.write': 'Registrar antropometría',
  'reports.read': 'Ver reportes',
  'image.manage': 'Gestionar objetivos de imagen del club',
  'document.manage': 'Gestionar objetivos de documentacion del club',
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const CLUB_WIDE_PERMISSIONS: Permission[] = [
  'club.manage', 'staff.read', 'staff.write', 'inventory.read', 'inventory.write',
  'finance.read', 'finance.write', 'reports.read', 'image.manage', 'document.manage',
];

export function isPermission(value: string): value is Permission {
  return value in PERMISSIONS;
}