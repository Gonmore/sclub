import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { attendanceApi } from '@/api/endpoints/attendance';
import { useCtxStore } from '@/stores/context.store';
import { ManualMarkSheet } from './ManualMarkSheet';
import { RequestsPanel } from './RequestsPanel';
import { SchedulesPanel } from './SchedulesPanel';

export function AttendancePage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const [tab, setTab] = useState('sessions');
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [markId, setMarkId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['attendance', clubId], queryFn: () => attendanceApi.sessions(clubId!), enabled: !!clubId });
  const create = useMutation({ mutationFn: (body: any) => attendanceApi.createSession(clubId!, body), onSuccess: () => { setTitle(''); setStart(''); setEnd(''); qc.invalidateQueries({ queryKey: ['attendance', clubId] }); } });
  const open = useMutation({ mutationFn: (id: string) => attendanceApi.open(clubId!, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', clubId] }) });
  const close = useMutation({ mutationFn: (id: string) => attendanceApi.close(clubId!, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', clubId] }) });

  return (
    <div>
      <PageHeader title="Asistencia" description="Sesiones, QR estático + ubicación, justificaciones" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <>
          <div className="flex gap-2 mb-4">
            {['sessions', 'schedules', 'requests'].map((t) => <Button key={t} size="sm" variant={tab === t ? 'default' : 'outline'} onClick={() => setTab(t)}>{t === 'sessions' ? 'Sesiones' : t === 'schedules' ? 'Horarios' : 'Solicitudes'}</Button>)}
          </div>

          {tab === 'sessions' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
              <div className="space-y-3">
                {q.isLoading && <div className="text-muted">Cargando...</div>}
                {q.data?.length === 0 && <EmptyState title="Sin sesiones" description="Crea una sesión ocasional o usa horarios." />}
                {q.data?.map((s) => (
                  <Card key={s.id}><CardContent className="p-4 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div><div className="font-semibold">{s.title}</div><div className="text-sm text-muted">{s.scheduledStart} · {s.eventType}</div></div>
                      <div className="flex items-center gap-2">
                        <Badge>{s.status}</Badge>
                        {s.status === 'scheduled' && <Button size="sm" onClick={() => open.mutate(s.id)}>Abrir</Button>}
                        {s.status === 'open' && <><Link to={`/live/${s.id}`}><Button size="sm" variant="outline">En vivo</Button></Link><Button size="sm" variant="danger" onClick={() => close.mutate(s.id)}>Cerrar</Button></>}
                      </div>
                    </div>
                    {s.status === 'open' && <Button size="sm" variant="ghost" onClick={() => setMarkId(s.id)}>Marcación manual</Button>}
                    <Dialog open={markId === s.id} onOpenChange={(o) => { if (!o) setMarkId(null); }}>
                      <DialogContent>
                        <DialogHeader title="Marcación manual" />
                        <ManualMarkSheet clubId={clubId!} sessionId={s.id} />
                      </DialogContent>
                    </Dialog>
                  </CardContent></Card>
                ))}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Sesión ocasional</h3>
                <div className="space-y-1"><Label>Título</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
                <div className="space-y-1"><Label>Inicio</Label><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
                <div className="space-y-1"><Label>Fin</Label><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
                {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message ?? 'Error'}</div>}
                <Button className="w-full" disabled={create.isPending || !title || !start || !end || !divisionId}
                  onClick={() => create.mutate({ title, eventType: 'training', divisionIds: [divisionId], scheduledStart: new Date(start).toISOString(), scheduledEnd: new Date(end).toISOString() })}>
                  {create.isPending ? 'Creando...' : 'Crear sesión'}
                </Button>
              </CardContent></Card>
            </div>
          )}
          {tab === 'schedules' && <SchedulesPanel clubId={clubId} divisionId={divisionId} />}
          {tab === 'requests' && <RequestsPanel clubId={clubId} />}
        </>
      )}
    </div>
  );
}