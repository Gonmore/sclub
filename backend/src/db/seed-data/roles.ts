export const DEFAULT_STAFF_ROLES: { code: string; name: string; permissions: string[] }[] = [
  { code: 'dt', name: 'Director Técnico', permissions: ['roster.read', 'staff.read', 'competition.read', 'competition.write', 'match.events.write', 'attendance.read', 'attendance.manage', 'history.read', 'reports.read'] },
  { code: 'assistant', name: 'Ayudante de campo', permissions: ['roster.read', 'competition.read', 'match.events.write', 'attendance.read', 'attendance.manage', 'history.read'] },
  { code: 'physical_coach', name: 'Preparador físico', permissions: ['roster.read', 'attendance.read', 'attendance.manage', 'physical.write', 'history.read'] },
  { code: 'kit_man', name: 'Utilero', permissions: ['roster.read', 'inventory.read', 'inventory.write'] },
  { code: 'medical', name: 'Kinesiólogo / Médico', permissions: ['roster.read', 'medical.read', 'medical.write', 'physical.write'] },
  { code: 'treasurer', name: 'Tesorería / Administrativo', permissions: ['roster.read', 'staff.read', 'finance.read', 'finance.write', 'inventory.read', 'reports.read'] },
  { code: 'image_manager', name: 'Encargado de imagen', permissions: ['roster.read', 'image.manage', 'reports.read'] },
  { code: 'document_manager', name: 'Encargado de documentación', permissions: ['roster.read', 'document.manage', 'reports.read'] },
];
