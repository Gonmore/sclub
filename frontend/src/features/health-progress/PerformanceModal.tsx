import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { healthApi } from '@/api/endpoints/health';

function Field({ label, children }: { label: string; children: any }) { return <div className="space-y-1"><Label>{label}</Label>{children}</div>; }

export function PerformanceModal({ open, onOpenChange, clubId, athleteId, canWrite, canRead = true, initialTab = 'tests' }: { open: boolean; onOpenChange: (o:boolean)=>void; clubId:string; athleteId:string; canWrite:boolean; canRead?: boolean; initialTab?: 'tests'|'progress'; }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'tests'|'progress'>(initialTab);
  const [msg, setMsg] = useState<string | null>(null);
  const metricsQ = useQuery({ queryKey: ['perf-metrics', clubId], queryFn: () => healthApi.metrics(clubId), enabled: open && !!clubId && canWrite });
  const progressQ = useQuery({ queryKey: ['perf-progress', clubId, athleteId], queryFn: () => healthApi.progress(clubId, athleteId), enabled: open && !!clubId && !!athleteId && canRead });
  const [measuredOn, setMeasuredOn] = useState(new Date().toISOString().slice(0,10));
  const [context, setContext] = useState<'preseason'|'regular'|'offseason'>('regular');
  const [values, setValues] = useState<Record<string, string>>({});
  const [newMetric, setNewMetric] = useState({ name:'', unit:'s', direction:'lower_better' as 'lower_better'|'higher_better', category:'custom' });

  const save = useMutation({
    mutationFn: () => {
      const tests = (metricsQ.data ?? []).flatMap((m:any) => {
        const v = values[m.key]; if (!v) return [];
        return [{ metricKey: m.key, metricId: typeof m.id === 'string' && m.id.includes('-') ? m.id : undefined, valueNumeric: Number(v), unit: m.unit }];
      });
      return healthApi.addTests(clubId, athleteId, { measuredOn, context, tests });
    },
    onSuccess: (res:any) => { qc.invalidateQueries({ queryKey: ['perf-progress', clubId, athleteId] }); setValues({}); setMsg((res?.summary ?? []).map((s:any)=>`${s.name}: ${s.trend} (${Number(s.delta).toFixed(2)} ${s.unit}) ${s.message}`).join(' | ') || 'Guardado.'); },
  });

  const addMetric = useMutation({
    mutationFn: () => healthApi.createMetric(clubId, newMetric),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['perf-metrics', clubId] }); setNewMetric({ name:'', unit:'s', direction:'lower_better', category:'custom' }); },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader title="Progreso físico (Cronómetro)" />
        <div className="flex gap-2 mb-3">{['tests','progress'].map((t)=><Button key={t} size="sm" variant={tab===t?'default':'outline'} onClick={()=>setTab(t as any)}>{t==='tests'?'Rendimiento físico':'Progreso'}</Button>)}</div>
        {msg && <div className="mb-3 text-sm rounded-sm border border-border bg-slate-50 p-2">{msg}</div>}

        {tab === 'tests' && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Fecha sesión"><Input type="date" value={measuredOn} onChange={(e)=>setMeasuredOn(e.target.value)} /></Field>
              <Field label="Contexto"><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={context} onChange={(e)=>setContext(e.target.value as any)}><option value="preseason">Pretemporada</option><option value="regular">Temporada regular</option><option value="offseason">Descanso</option></select></Field>
              <div className="text-xs text-muted self-end">Ingresa solo las métricas evaluadas. Se guarda como snapshot.</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 max-h-[45vh] overflow-auto pr-1">
              {(metricsQ.data ?? []).map((m:any)=>(<Field key={m.key} label={`${m.name} (${m.unit})`}><Input value={values[m.key] ?? ''} onChange={(e)=>setValues({...values,[m.key]:e.target.value})} placeholder={m.direction==='lower_better'?'Menor es mejor':'Mayor es mejor'} /></Field>))}
            </div>
            <div className="border-t border-border pt-3 space-y-2">
              <div className="font-semibold text-sm">Agregar métrica personalizada</div>
              <div className="grid gap-2 sm:grid-cols-4">
                <Input placeholder="Nombre" value={newMetric.name} onChange={(e)=>setNewMetric({...newMetric,name:e.target.value})} />
                <Input placeholder="Unidad (s, cm, kg, W)" value={newMetric.unit} onChange={(e)=>setNewMetric({...newMetric,unit:e.target.value})} />
                <select className="h-11 rounded-sm border border-border bg-white px-2" value={newMetric.direction} onChange={(e)=>setNewMetric({...newMetric,direction:e.target.value as any})}><option value="lower_better">Menor es mejor</option><option value="higher_better">Mayor es mejor</option></select>
                <Button variant="outline" disabled={!canWrite || !newMetric.name || addMetric.isPending} onClick={()=>addMetric.mutate()}>Agregar</Button>
              </div>
            </div>
            <Button disabled={!canWrite || save.isPending} onClick={()=>save.mutate()}>{save.isPending?'Guardando...':'Guardar sesión'}</Button>
          </div>
        )}

        {tab === 'progress' && (
          <div className="space-y-3">
            {(progressQ.data?.items ?? []).map((p:any)=>(
              <div key={p.metricKey} className="border border-border rounded-sm p-3">
                <div className="flex items-center justify-between gap-2"><div className="font-semibold text-sm">{p.name}</div><div className="text-xs text-muted">Tendencia: {p.trend?.label} ({Number(p.trend?.pct ?? 0).toFixed(1)}%)</div></div>
                <div className="text-xs text-muted mt-1">Mejor marca: {p.best ? `${p.best.valueNumeric} ${p.unit} (${p.best.measuredOn})` : '-'}</div>
                <div className="mt-2 grid gap-1">
                  {(p.last3 ?? []).map((r:any)=>(<div key={r.id} className="text-xs flex justify-between border-b border-border py-1"><span>{r.measuredOn} · {r.context}</span><span>{r.valueNumeric} {r.unit}</span></div>))}
                </div>
              </div>
            ))}
            {(progressQ.data?.items ?? []).length === 0 && <div className="text-xs text-muted">Sin tests registrados.</div>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
