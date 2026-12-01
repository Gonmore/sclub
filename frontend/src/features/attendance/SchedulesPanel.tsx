import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { attendanceApi } from '@/api/endpoints/attendance';

export function SchedulesPanel({ clubId, divisionId }: { clubId: string; divisionId: string | null }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:30');
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const q = useQuery({ queryKey: ['schedules', clubId], queryFn: () => attendanceApi.schedules(clubId) });
  const create = useMutation({ mutationFn: (body: any) => attendanceApi.createSchedule(clubId, body), onSuccess: () => { setTitle(''); qc.invalidateQueries({ queryKey: ['schedules', clubId] }); } });
  const deactivate = useMutation({ mutationFn: (id: string) => attendanceApi.deactivateSchedule(clubId, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['schedules', clubId] }) });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        {q.data?.length === 0 && <div className="text-sm text-muted">Sin horarios.</div>}
        {q.data?.map((s: any) => (
          <Card key={s.id}><CardContent className="p-4 flex items-center justify-between">
            <div><div className="font-semibold">{s.title}</div><div className="text-sm text-muted">{s.startTime}–{s.endTime} · días {s.weekdays.join(',')}</div></div>
            <div className="flex items-center gap-2"><Badge>{s.isActive ? 'activo' : 'inactivo'}</Badge>{s.isActive && <Button size="sm" variant="danger" onClick={() => deactivate.mutate(s.id)}>Desactivar</Button>}</div>
          </CardContent></Card>
        ))}
      </div>
      <Card><CardContent className="p-4 space-y-3">
        <h3 className="font-semibold">Nuevo horario</h3>
        <div className="space-y-1"><Label>Título</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="space-y-1"><Label>Inicio</Label><Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></div>
        <div className="space-y-1"><Label>Fin</Label><Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></div>
        <div className="space-y-1"><Label>Desde</Label><Input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} /></div>
        {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message ?? 'Error'}</div>}
        <Button className="w-full" disabled={create.isPending || !title || !divisionId}
          onClick={() => create.mutate({ title, eventType: 'training', divisionIds: [divisionId], weekdays: [1, 2, 3, 4, 5], startTime, endTime, validFrom })}>
          {create.isPending ? 'Creando...' : 'Crear horario'}
        </Button>
        {!divisionId && <div className="text-xs text-muted">Selecciona una división.</div>}
      </CardContent></Card>
    </div>
  );
}