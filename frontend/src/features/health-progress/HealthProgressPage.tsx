import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AvatarName } from '@/components/common/AvatarName';
import { healthApi } from '@/api/endpoints/health';
import { useCtxStore } from '@/stores/context.store';
import { useMeContext } from '@/hooks/usePermissions';
import { useAuthStore } from '@/stores/auth.store';
import { HeartPulse, Timer } from 'lucide-react';
import { HealthModal } from './HealthModal';
import { PerformanceModal } from './PerformanceModal';
import { AthleteStatsModal } from './AthleteStatsModal';

export function HealthProgressPage() {
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const me = useMeContext();
  const tenant = me.data?.tenants.find((t) => t.clubs.some((c) => c.id === clubId));
  const club = tenant?.clubs.find((c) => c.id === clubId);
  const user = useAuthStore((s) => s.user);
  const isTenantAdmin = tenant?.role === 'owner' || tenant?.role === 'admin' || !!user?.isPlatformAdmin;
  const isClubAdmin = isTenantAdmin || !!club?.isClubAdmin;
  const hasPerm = (p: string) => !!club && (isClubAdmin || (club.clubPerms ?? []).includes(p) || (club.clubPerms ?? []).includes('*'));
  const canView = !!club?.modules?.includes('history') && hasPerm('history.read');
  const canMedicalRead = canView || hasPerm('medical.read');
  const canMedicalWrite = hasPerm('medical.write');
  const canPhysicalWrite = hasPerm('physical.write');
  const canPhysicalRead = canView || hasPerm('physical.read') || canPhysicalWrite;
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState('');
  const [params] = useSearchParams();
  const deepAthleteId = params.get('athleteId');
  const deepTab = params.get('tab');
  const [modal, setModal] = useState<{ athlete:any; kind:'health'|'performance'|'stats'; tab?: any } | null>(null);

  const q = useQuery({ queryKey: ['health-overview', clubId, divisionId, search], queryFn: () => healthApi.overview(clubId!, { divisionId: divisionId ?? undefined, search: search || undefined }), enabled: !!clubId && canView });

  const items = useMemo(() => (q.data?.items ?? []).filter((a:any) => !availability || a.availability === availability), [q.data, availability]);
  const deepAthlete = useMemo(() => (q.data?.items ?? []).find((a:any) => a.id === deepAthleteId), [q.data, deepAthleteId]);

  return (
    <div>
      <PageHeader title="Salud y Progreso" description="Seguimiento individual: salud, lesiones y rendimiento físico." />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !club?.modules.includes('history') && <EmptyState title="Módulo no habilitado" description="Habilita Históricos en el club para usar Salud y Progreso." />}
      {clubId && club?.modules.includes('history') && !canView && <EmptyState title="Sin permiso" description="Necesitas permiso history.read para ver Salud y Progreso." />}
      {clubId && canView && (
        <div className="space-y-4">
          <Card><CardContent className="p-3 flex flex-wrap gap-3 items-end">
            <div className="space-y-1 flex-1 min-w-[220px]"><Label>Buscar</Label><Input placeholder="Nombre, CI o dorsal..." value={search} onChange={(e)=>setSearch(e.target.value)} /></div>
            <div className="space-y-1"><Label>Disponibilidad</Label><select className="h-11 rounded-sm border border-border bg-white px-2" value={availability} onChange={(e)=>setAvailability(e.target.value)}><option value="">Todas</option><option value="available">Disponible</option><option value="injured">Lesionado</option><option value="rehab">Rehabilitación</option></select></div>
            {deepAthlete && <Button variant="outline" onClick={()=>setModal({ athlete: deepAthlete, kind: deepTab==='performance'?'performance':'health', tab: deepTab==='performance'?'tests':'data' })}>Abrir jugador del enlace</Button>}
          </CardContent></Card>

          {q.isLoading && <div className="text-muted">Cargando...</div>}
          {items.length === 0 && !q.isLoading && <EmptyState title="Sin jugadores" description="No hay jugadores para los filtros seleccionados." />}
          <Card><CardContent className="p-0 overflow-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left">
                <th className="py-2 px-3">Jugador</th>
                <th className="py-2 px-3">Categoría</th>
                <th className="py-2 px-3">Disponibilidad</th>
                <th className="py-2 px-3">Última medición</th>
                <th className="py-2 px-3 text-right">Acciones</th>
              </tr></thead>
              <tbody>
                {items.map((a:any) => (
                  <tr key={a.id} className="border-b border-border last:border-0">
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarName firstName={a.firstName} lastName={a.lastName} avatarUrl={a.avatarUrl} size={30} />
                        <div className="min-w-0"><div className="font-medium truncate">{a.firstName} {a.lastName}</div><div className="text-xs text-muted">#{a.jerseyNumber ?? '-'}</div></div>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-muted">{(a.categories ?? []).join(', ') || '-'}</td>
                    <td className="py-2 px-3"><Badge className={a.availability==='available'?'bg-success text-white':a.availability==='rehab'?'bg-warning text-white':'bg-danger text-white'}>{a.availability==='available'?'Disponible':a.availability==='rehab'?'Rehab':'Lesionado'}</Badge></td>
                    <td className="py-2 px-3 text-muted">{a.lastMeasurementOn ?? '-'}</td>
                    <td className="py-2 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" className="h-9 w-9 inline-flex items-center justify-center rounded-sm hover:bg-slate-100 text-rose-600 disabled:opacity-40" title="Datos de salud / lesión" aria-label="Salud" disabled={!canMedicalRead} onClick={()=>setModal({ athlete:a, kind:'health', tab:'data' })}><HeartPulse className="h-5 w-5" /></button>
                        <button type="button" className="h-9 w-9 inline-flex items-center justify-center rounded-sm hover:bg-slate-100 text-sky-700 disabled:opacity-40" title="Rendimiento / progreso" aria-label="Rendimiento" disabled={!canPhysicalRead} onClick={()=>setModal({ athlete:a, kind:'performance', tab:'tests' })}><Timer className="h-5 w-5" /></button>
                        <Button size="sm" variant="ghost" onClick={()=>setModal({ athlete:a, kind:'stats' })}>Ver resumen</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent></Card>
        </div>
      )}

      {modal?.kind === 'health' && clubId && <HealthModal open onOpenChange={(o)=>!o&&setModal(null)} clubId={clubId} athleteId={modal.athlete.id} canRead={canMedicalRead} canWrite={canMedicalWrite} initialTab={modal.tab ?? 'data'} />}
      {modal?.kind === 'performance' && clubId && <PerformanceModal open onOpenChange={(o)=>!o&&setModal(null)} clubId={clubId} athleteId={modal.athlete.id} canRead={canPhysicalRead} canWrite={canPhysicalWrite} initialTab={modal.tab ?? 'tests'} />}
      {modal?.kind === 'stats' && clubId && <AthleteStatsModal open onOpenChange={(o)=>!o&&setModal(null)} clubId={clubId} athlete={modal.athlete} canMedicalRead={canMedicalRead} canMedicalWrite={canMedicalWrite} canPhysicalRead={canPhysicalRead} canPhysicalWrite={canPhysicalWrite} />}
    </div>
  );
}
