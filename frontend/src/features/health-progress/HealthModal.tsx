import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { healthApi } from '@/api/endpoints/health';
import { uploadFile } from '@/api/endpoints/files';

const TABS = [
  { key: 'data', label: 'Datos de salud' },
  { key: 'injury', label: 'Lesión' },
  { key: 'history', label: 'Historia clínica' },
] as const;

function Field({ label, children }: { label: string; children: any }) {
  return <div className="space-y-1"><Label>{label}</Label>{children}</div>;
}

export function HealthModal({ open, onOpenChange, clubId, athleteId, canWrite, canRead = true, initialTab = 'data' }: { open: boolean; onOpenChange: (o: boolean) => void; clubId: string; athleteId: string; canWrite: boolean; canRead?: boolean; initialTab?: 'data'|'injury'|'history'; }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'data'|'injury'|'history'>(initialTab);
  const [msg, setMsg] = useState<string | null>(null);
  const measQ = useQuery({ queryKey: ['health-meas', clubId, athleteId], queryFn: () => healthApi.measurements(clubId, athleteId), enabled: open && !!clubId && !!athleteId && canRead });
  const injQ = useQuery({ queryKey: ['health-inj', clubId, athleteId], queryFn: () => healthApi.injuries(clubId, athleteId), enabled: open && !!clubId && !!athleteId && canRead });
  const histQ = useQuery({ queryKey: ['health-hist', clubId, athleteId], queryFn: () => healthApi.history(clubId, athleteId), enabled: open && !!clubId && !!athleteId && canRead && tab === 'history' });
  const catQ = useQuery({ queryKey: ['inj-cat', clubId], queryFn: () => healthApi.injuryCatalog(clubId), enabled: open && !!clubId && canRead });

  const [m, setM] = useState<any>({ measuredOn: new Date().toISOString().slice(0,10), heightCm:'', weightKg:'', bodyFatPct:'', restingHrBpm:'', recoveryHrBpm:'', systolicBp:'', diastolicBp:'', waistCm:'', notes:'' });
  const saveMeas = useMutation({
    mutationFn: () => healthApi.addMeasurement(clubId, athleteId, { ...m, restingHrBpm: m.restingHrBpm?Number(m.restingHrBpm):undefined, recoveryHrBpm: m.recoveryHrBpm?Number(m.recoveryHrBpm):undefined, systolicBp:m.systolicBp?Number(m.systolicBp):undefined, diastolicBp:m.diastolicBp?Number(m.diastolicBp):undefined }),
    onSuccess: (res: any) => { qc.invalidateQueries({ queryKey: ['health-meas', clubId, athleteId] }); qc.invalidateQueries({ queryKey: ['health-overview', clubId] }); const d = res?.summary?.deltas?.map((x:any)=>`${x.metric}: ${x.delta==null?'sin dato':(x.delta>0?'+':'')+Number(x.delta).toFixed(2)} (${x.trend})`).join(' · '); setMsg(d || res?.summary?.message || 'Guardado.'); },
  });

  const [inj, setInj] = useState<any>({ occurredOn: new Date().toISOString().slice(0,10), context:'training', bodyPart:'', side:'', injuryType:'', severity:'minor', status:'active', notes:'', estimatedDaysOut:'', expectedReturnOn:'' });
  const [injFile, setInjFile] = useState<File | null>(null);
  const saveInj = useMutation({
    mutationFn: async () => {
      let fileIds: string[] = [];
      if (injFile) fileIds = [await uploadFile(injFile, { purpose: 'medical_document', clubId })];
      return healthApi.addInjury(clubId, athleteId, { ...inj, estimatedDaysOut: inj.estimatedDaysOut?Number(inj.estimatedDaysOut):undefined, expectedReturnOn: inj.expectedReturnOn || undefined, fileIds });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['health-inj', clubId, athleteId] }); qc.invalidateQueries({ queryKey: ['health-overview', clubId] }); setInjFile(null); setMsg('Lesión registrada. Disponibilidad actualizada.'); },
  });
  const patchInj = useMutation({ mutationFn: ({ id, body }: any) => healthApi.patchInjury(clubId, athleteId, id, body), onSuccess: () => { qc.invalidateQueries({ queryKey: ['health-inj', clubId, athleteId] }); qc.invalidateQueries({ queryKey: ['health-overview', clubId] }); } });

  const ref = measQ.data?.reference;
  const last = measQ.data?.items?.[0];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader title="Salud (Corazón)" />
        <div className="flex gap-2 mb-3 flex-wrap">{TABS.map((t) => <Button key={t.key} size="sm" variant={tab===t.key?'default':'outline'} onClick={()=>setTab(t.key)}>{t.label}</Button>)}</div>
        {msg && <div className="mb-3 text-sm rounded-sm border border-border bg-slate-50 p-2">{msg}</div>}

        {tab === 'data' && (
          <div className="space-y-3">
            <div className="text-xs text-muted">Referencia orientativa (no diagnóstico). FC reposo: {ref?.restingHrBpm?.join('-') ?? '-'} lpm · IMC: {ref?.bmi?.join('-') ?? '-'} · % grasa: {ref?.bodyFatPct?.join('-') ?? '-'}%.</div>
            {last && <div className="text-xs text-muted">Última medición: {last.measuredOn} · Peso {last.weightKg ?? '-'} kg · IMC {last.bmi ?? '-'} · FC {last.restingHrBpm ?? '-'} lpm</div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Fecha medición"><Input type="date" value={m.measuredOn} onChange={(e)=>setM({...m, measuredOn:e.target.value})} /></Field>
              <Field label="Talla (cm)"><Input value={m.heightCm} onChange={(e)=>setM({...m, heightCm:e.target.value})} placeholder={last?.heightCm ?? 'Ej. 175'} /></Field>
              <Field label="Peso (kg)"><Input value={m.weightKg} onChange={(e)=>setM({...m, weightKg:e.target.value})} placeholder={last?.weightKg ?? 'Ej. 70'} /></Field>
              <Field label="% grasa corporal"><Input value={m.bodyFatPct} onChange={(e)=>setM({...m, bodyFatPct:e.target.value})} placeholder={last?.bodyFatPct ?? 'Ej. 15'} /></Field>
              <Field label="FC reposo (lpm)"><Input value={m.restingHrBpm} onChange={(e)=>setM({...m, restingHrBpm:e.target.value})} placeholder={String(last?.restingHrBpm ?? 'Ej. 60')} /></Field>
              <Field label="FC post-esfuerzo (lpm)"><Input value={m.recoveryHrBpm} onChange={(e)=>setM({...m, recoveryHrBpm:e.target.value})} placeholder="Opcional" /></Field>
              <Field label="Presión sistólica"><Input value={m.systolicBp} onChange={(e)=>setM({...m, systolicBp:e.target.value})} placeholder="Opcional" /></Field>
              <Field label="Presión diastólica"><Input value={m.diastolicBp} onChange={(e)=>setM({...m, diastolicBp:e.target.value})} placeholder="Opcional" /></Field>
              <Field label="Perímetro cintura (cm)"><Input value={m.waistCm} onChange={(e)=>setM({...m, waistCm:e.target.value})} placeholder="Opcional" /></Field>
              <Field label="Notas"><Input value={m.notes} onChange={(e)=>setM({...m, notes:e.target.value})} /></Field>
            </div>
            <Button disabled={!canWrite || saveMeas.isPending} onClick={()=>saveMeas.mutate()}>{saveMeas.isPending?'Guardando...':'Guardar medición'}</Button>
            <div className="border-t border-border pt-3">
              <div className="font-semibold text-sm mb-2">Últimos 3 registros</div>
              {(measQ.data?.items ?? []).slice(0,3).map((r:any)=>(<div key={r.id} className="text-xs border-b border-border py-1 flex justify-between gap-2"><span>{r.measuredOn}</span><span>Peso {r.weightKg ?? '-'} · IMC {r.bmi ?? '-'} · %Grasa {r.bodyFatPct ?? '-'} · FC {r.restingHrBpm ?? '-'}</span></div>))}
              {(measQ.data?.items ?? []).length === 0 && <div className="text-xs text-muted">Sin mediciones. Al guardar se calculará el resumen y deltas.</div>}
            </div>
          </div>
        )}

        {tab === 'injury' && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo de lesión"><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={inj.injuryType} onChange={(e)=>setInj({...inj, injuryType:e.target.value, catalogKey:e.target.value})}><option value="">Seleccionar...</option>{(catQ.data ?? []).map((c:any)=><option key={c.code ?? c.id} value={c.name ?? c.code}>{c.name}</option>)}<option value="__custom__">Agregar nueva...</option></select></Field>
              {inj.injuryType === '__custom__' && <Field label="Nueva lesión"><Input value={inj.customName} onChange={(e)=>setInj({...inj, customName:e.target.value, injuryType:e.target.value})} placeholder="Nombre de lesión" /></Field>}
              <Field label="Zona corporal"><Input value={inj.bodyPart} onChange={(e)=>setInj({...inj, bodyPart:e.target.value})} /></Field>
              <Field label="Lado"><Input value={inj.side} onChange={(e)=>setInj({...inj, side:e.target.value})} placeholder="izq/der/bilateral" /></Field>
              <Field label="Severidad"><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={inj.severity} onChange={(e)=>setInj({...inj, severity:e.target.value})}><option value="minor">Leve</option><option value="moderate">Moderada</option><option value="severe">Grave</option></select></Field>
              <Field label="Contexto"><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={inj.context} onChange={(e)=>setInj({...inj, context:e.target.value})}><option value="training">Entrenamiento</option><option value="match">Partido</option><option value="other">Otro</option></select></Field>
              <Field label="Fecha"><Input type="date" value={inj.occurredOn} onChange={(e)=>setInj({...inj, occurredOn:e.target.value})} /></Field>
              <Field label="Días estimados baja"><Input value={inj.estimatedDaysOut} onChange={(e)=>setInj({...inj, estimatedDaysOut:e.target.value})} /></Field>
              <Field label="Retorno esperado"><Input type="date" value={inj.expectedReturnOn} onChange={(e)=>setInj({...inj, expectedReturnOn:e.target.value})} /></Field>
              <Field label="Estado"><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={inj.status} onChange={(e)=>setInj({...inj, status:e.target.value})}><option value="active">Lesionado</option><option value="rehab">Rehabilitación</option><option value="cleared">Alta</option></select></Field>
              <Field label="Foto/adjunto"><Input type="file" accept="image/*,application/pdf" onChange={(e)=>setInjFile(e.target.files?.[0] ?? null)} /></Field>
              <div className="sm:col-span-2"><Field label="Notas/diagnóstico"><Input value={inj.notes} onChange={(e)=>setInj({...inj, notes:e.target.value})} /></Field></div>
            </div>
            <Button disabled={!canWrite || saveInj.isPending || !inj.injuryType || !inj.bodyPart} onClick={()=>saveInj.mutate()}>{saveInj.isPending?'Guardando...':'Registrar lesión / cambiar estado'}</Button>
            <div className="border-t border-border pt-3 space-y-2">
              <div className="font-semibold text-sm">Historial de lesiones</div>
              {(injQ.data ?? []).map((i:any)=>(<div key={i.id} className="text-sm border-b border-border py-2 flex items-center justify-between gap-2"><div><div className="font-medium">{i.injuryType} · {i.bodyPart}</div><div className="text-xs text-muted">{i.occurredOn} · {i.context} · {i.severity}</div></div><div className="flex items-center gap-2"><Badge className={i.status==='cleared'?'bg-success text-white':i.status==='rehab'?'bg-warning text-white':'bg-danger text-white'}>{i.status}</Badge>{i.status!=='cleared' && <Button size="sm" variant="outline" disabled={!canWrite || patchInj.isPending} onClick={()=>patchInj.mutate({id:i.id, body:{status:'cleared', clearedOn:new Date().toISOString().slice(0,10)}})}>Dar alta</Button>}</div></div>))}
              {(injQ.data ?? []).length === 0 && <div className="text-xs text-muted">Sin lesiones registradas.</div>}
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-2">
            {(histQ.data?.items ?? []).map((it:any)=>(<div key={`${it.type}-${it.id}`} className="text-sm border-b border-border py-2"><div className="flex justify-between gap-2"><span className="font-medium">{it.title}</span><span className="text-xs text-muted">{it.date}</span></div><div className="text-xs text-muted">{it.detail}</div></div>))}
            {(histQ.data?.items ?? []).length === 0 && <div className="text-xs text-muted">Sin historial clínico.</div>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
