import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { healthApi } from '@/api/endpoints/health';
import { medicalApi } from '@/api/endpoints/medical';
import { HealthModal } from './HealthModal';
import { PerformanceModal } from './PerformanceModal';

export function AthleteStatsModal({ open, onOpenChange, clubId, athlete, canMedicalRead, canMedicalWrite, canPhysicalRead, canPhysicalWrite }: { open: boolean; onOpenChange: (o:boolean)=>void; clubId:string; athlete:any; canMedicalRead:boolean; canMedicalWrite:boolean; canPhysicalRead:boolean; canPhysicalWrite:boolean; }) {
  const [healthOpen, setHealthOpen] = useState<false | 'data' | 'injury' | 'history'>(false);
  const [perfOpen, setPerfOpen] = useState<false | 'tests' | 'progress'>(false);
  const canPhysical = canPhysicalRead || canPhysicalWrite;
  const summaryQ = useQuery({ queryKey: ['med-summary', clubId, athlete?.id], queryFn: () => medicalApi.summary(clubId, athlete.id), enabled: open && !!clubId && !!athlete?.id && canMedicalRead });
  const sportsQ = useQuery({ queryKey: ['sports-summary', clubId, athlete?.id], queryFn: () => healthApi.sportsSummary(clubId, athlete.id), enabled: open && !!clubId && !!athlete?.id });
  const measQ = useQuery({ queryKey: ['health-meas', clubId, athlete?.id], queryFn: () => healthApi.measurements(clubId, athlete.id), enabled: open && !!clubId && !!athlete?.id && canMedicalRead });
  const progQ = useQuery({ queryKey: ['perf-progress', clubId, athlete?.id], queryFn: () => healthApi.progress(clubId, athlete.id), enabled: open && !!clubId && !!athlete?.id && canPhysical });

  const last = measQ.data?.items?.[0];
  const s = sportsQ.data?.totals;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl">
          <DialogHeader title={`Estadísticas · ${athlete?.firstName ?? ''} ${athlete?.lastName ?? ''}`} />
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-sm border border-border p-3">
              <div className="font-semibold text-sm mb-2">Deportivo</div>
              <div className="text-xs text-muted">Categorías: {(sportsQ.data?.categories ?? []).join(', ') || '-'}</div>
              <div className="text-sm mt-2 space-y-1">
                <div>Partidos: {s?.matches ?? 0} (titular {s?.starts ?? 0})</div>
                <div>Minutos: {s?.minutes ?? 0}</div>
                <div>Goles: {s?.goals ?? 0} · Asist.: {s?.assists ?? 0}</div>
                <div>Tarjetas: A {s?.yellow ?? 0} / R {s?.red ?? 0}</div>
              </div>
            </div>
            <div className="rounded-sm border border-border p-3">
              <div className="font-semibold text-sm mb-2">Salud</div>
              <div className="flex items-center gap-2 mb-2"><span className="text-xs text-muted">Disponibilidad</span><Badge className={summaryQ.data?.availability === 'available' ? 'bg-success text-white' : summaryQ.data?.availability === 'rehab' ? 'bg-warning text-white' : 'bg-danger text-white'}>{summaryQ.data?.availability ?? '-'}</Badge></div>
              <div className="text-sm space-y-1">
                <div>Lesiones activas: {summaryQ.data?.activeInjuries ?? 0}</div>
                <div>Rehab: {summaryQ.data?.rehabInjuries ?? 0}</div>
                <div className="text-xs text-muted pt-1">Última medición: {last?.measuredOn ?? '-'}</div>
                <div className="text-xs text-muted">Peso {last?.weightKg ?? '-'} kg · IMC {last?.bmi ?? '-'} · FC {last?.restingHrBpm ?? '-'}</div>
              </div>
            </div>
            <div className="rounded-sm border border-border p-3">
              <div className="font-semibold text-sm mb-2">Progreso</div>
              {(progQ.data?.items ?? []).slice(0,3).map((p:any)=>(<div key={p.metricKey} className="text-xs border-b border-border py-1 flex justify-between gap-2"><span>{p.name}</span><span>{p.last3?.[0]?.valueNumeric ?? '-'} {p.unit} · {p.trend?.label ?? '-'}</span></div>))}
              {(progQ.data?.items ?? []).length === 0 && <div className="text-xs text-muted">Sin tests registrados.</div>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button size="sm" variant="outline" disabled={!canMedicalRead} onClick={()=>setHealthOpen('data')}>Datos de salud</Button>
            <Button size="sm" variant="outline" disabled={!canMedicalRead} onClick={()=>setHealthOpen('injury')}>Lesión / Historia</Button>
            <Button size="sm" variant="outline" disabled={!canPhysical} onClick={()=>setPerfOpen('tests')}>Rendimiento</Button>
            <Button size="sm" variant="outline" disabled={!canPhysical} onClick={()=>setPerfOpen('progress')}>Progreso</Button>
          </div>
          <div className="text-[11px] text-muted">Editable según permisos. Referencias orientativas, no diagnóstico.</div>
        </DialogContent>
      </Dialog>
      {healthOpen && athlete?.id && <HealthModal open={!!healthOpen} onOpenChange={(o)=>!o&&setHealthOpen(false)} clubId={clubId} athleteId={athlete.id} canRead={canMedicalRead} canWrite={canMedicalWrite} initialTab={healthOpen} />}
      {perfOpen && athlete?.id && <PerformanceModal open={!!perfOpen} onOpenChange={(o)=>!o&&setPerfOpen(false)} clubId={clubId} athleteId={athlete.id} canRead={canPhysical} canWrite={canPhysicalWrite} initialTab={perfOpen} />}
    </>
  );
}
