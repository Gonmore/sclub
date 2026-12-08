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
import { HeartPulse, Timer } from 'lucide-react';
import { HealthModal } from './HealthModal';
import { PerformanceModal } from './PerformanceModal';
import { AthleteStatsModal } from './AthleteStatsModal';

export function HealthProgressPage() {
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const me = useMeContext();
  const club = me.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId);
  const canMedicalRead = !!club && (club.isClubAdmin || club.clubPerms.includes('medical.read'));
  const canMedicalWrite = !!club && (club.isClubAdmin || club.clubPerms.includes('medical.write'));
  const canPhysicalWrite = !!club && (club.isClubAdmin || club.clubPerms.includes('physical.write'));
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState('');
  const [params] = useSearchParams();
  const deepAthleteId = params.get('athleteId');
  const deepTab = params.get('tab');
  const [modal, setModal] = useState<{ athlete:any; kind:'health'|'performance'|'stats'; tab?: any } | null>(null);

  const q = useQuery({ queryKey: ['health-overview', clubId, divisionId, search], queryFn: () => healthApi.overview(clubId!, { divisionId: divisionId ?? undefined, search: search || undefined }), enabled: !!clubId && !!club?.modules.includes('history') });

  const items = useMemo(() => (q.data?.items ?? []).filter((a:any) => !availability || a.availability === availability), [q.data, availability]);
  const deepAthlete = useMemo(() => (q.data?.items ?? []).find((a:any) => a.id === deepAthleteId), [q.data, deepAthleteId]);

  return (
    <div>
      <PageHeader title="Salud y Progreso" description="Seguimiento individual: salud, lesiones y rendimiento físico." />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !club?.modules.includes('history') && <EmptyState title="Módulo no habilitado" description="Habilita Históricos en el club para usar Salud y Progreso." />}
      {clubId && club?.modules.includes('history') && (
        <div className="space-y-4">
          <Card><CardContent className="p-3 flex flex-wrap gap-3 items-end">
            <div className="space-y-1 flex-1 min-w-[220px]"><Label>Buscar</Label><Input placeholder="Nombre, CI o dorsal..." value={search} onChange={(e)=>setSearch(e.target.value)} /></div>
            <div className="space-y-1"><Label>Disponibilidad</Label><select className="h-11 rounded-sm border border-border bg-white px-2" value={availability} onChange={(e)=>setAvailability(e.target.value)}><option value="">Todas</option><option value="available">Disponible</option><option value="injured">Lesionado</option><option value="rehab">Rehabilitación</option></select></div>
            {deepAthlete && <Button variant="outline" onClick={()=>setModal({ athlete: deepAthlete, kind: deepTab==='performance'?'performance':'health', tab: deepTab==='performance'?'tests':'data' })}>Abrir jugador del enlace</Button>}
          </CardContent></Card>

          {q.isLoading && <div className="text-muted">Cargando...</div>}
          {items.length === 0 && !q.isLoading && <EmptyState title="Sin jugadores" description="No hay jugadores para los filtros seleccionados." />}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((a:any) => (
              <Card key={a.id}><CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AvatarName firstName={a.firstName} lastName={a.lastName} avatarUrl={a.avatarUrl} size={34} />
                    <div className="min-w-0"><div className="font-semibold truncate">{a.firstName} {a.lastName}</div><div className="text-xs text-muted truncate">{(a.categories ?? []).join(', ') || 'Sin división'} · #{a.jerseyNumber ?? '-'}</div></div>
                  </div>
                  <Badge className={a.availability==='available'?'bg-success text-white':a.availability==='rehab'?'bg-warning text-white':'bg-danger text-white'}>{a.availability==='available'?'Disponible':a.availability==='rehab'?'Rehab':'Lesionado'}</Badge>
                </div>
                <div className="text-xs text-muted">Última medición: {a.lastMeasurementOn ?? '-'}</div>
                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" variant="outline" disabled={!canMedicalRead} onClick={()=>setModal({ athlete:a, kind:'health', tab:'data' })}><HeartPulse className="h-4 w-4" />Corazón</Button>
                  <Button size="sm" variant="outline" disabled={!canPhysicalWrite && !canMedicalRead} onClick={()=>setModal({ athlete:a, kind:'performance', tab:'tests' })}><Timer className="h-4 w-4" />Cronómetro</Button>
                  <Button size="sm" variant="ghost" onClick={()=>setModal({ athlete:a, kind:'stats' })}>Ver resumen</Button>
                </div>
              </CardContent></Card>
            ))}
          </div>
        </div>
      )}

      {modal?.kind === 'health' && clubId && <HealthModal open onOpenChange={(o)=>!o&&setModal(null)} clubId={clubId} athleteId={modal.athlete.id} canWrite={canMedicalWrite} initialTab={modal.tab ?? 'data'} />}
      {modal?.kind === 'performance' && clubId && <PerformanceModal open onOpenChange={(o)=>!o&&setModal(null)} clubId={clubId} athleteId={modal.athlete.id} canWrite={canPhysicalWrite} initialTab={modal.tab ?? 'tests'} />}
      {modal?.kind === 'stats' && clubId && <AthleteStatsModal open onOpenChange={(o)=>!o&&setModal(null)} clubId={clubId} athlete={modal.athlete} canMedicalRead={canMedicalRead} canMedicalWrite={canMedicalWrite} canPhysicalWrite={canPhysicalWrite} />}
    </div>
  );
}
