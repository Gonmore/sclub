import { useEffect } from 'react';
import { useMeContext } from '@/hooks/usePermissions';
import { useCtxStore } from '@/stores/context.store';

function hexToTriplet(hex?: string | null): string | null {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16); const g = parseInt(hex.slice(3, 5), 16); const b = parseInt(hex.slice(5, 7), 16);
  return `${r} ${g} ${b}`;
}
function darken(hex?: string | null): string | null {
  const t = hexToTriplet(hex); if (!t) return null;
  const [r, g, b] = t.split(' ').map(Number);
  return `${Math.round(r * 0.85)} ${Math.round(g * 0.85)} ${Math.round(b * 0.85)}`;
}

function fg(hex?: string | null): string {
  const t = hexToTriplet(hex); if (!t) return '255 255 255';
  const [r, g, b] = t.split(' ').map(Number);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '15 23 42' : '255 255 255';
}

export function useClubTheme() {
  const me = useMeContext();
  const tenantId = useCtxStore((s) => s.tenantId);
  const clubId = useCtxStore((s) => s.clubId);
  useEffect(() => {
    const club = me.data?.tenants.find((t) => t.id === tenantId)?.clubs.find((c) => c.id === clubId);
    const root = document.documentElement;
    const primary = hexToTriplet(club?.primaryColor) ?? '5 150 105';
    const secondary = hexToTriplet(club?.secondaryColor) ?? '15 23 42';
    root.style.setProperty('--c-primary', primary);
    root.style.setProperty('--c-primary-dark', darken(club?.primaryColor) ?? '4 120 87');
    root.style.setProperty('--c-secondary', secondary);
    root.style.setProperty('--c-primary-fg', fg(club?.primaryColor));
    root.style.setProperty('--c-secondary-fg', fg(club?.secondaryColor));
  }, [me.data, tenantId, clubId]);
}