import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Eye, QrCode, Cone, MapPin } from 'lucide-react';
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
import { useClubPerms, useMeContext } from '@/hooks/usePermissions';
import { env } from '@/config/env';
import { ManualMarkSheet } from './ManualMarkSheet';
import { RequestsPanel } from './RequestsPanel';
import { SchedulesPanel } from './SchedulesPanel';
import { LocationPickerModal } from './LocationPickerModal';

const TYPE_OPTIONS = [
  { value: 'training', label: 'Físico' },
  { value: 'training_tactical', label: 'Táctico', map: 'training' },
  { value: 'training_technical', label: 'Técnico', map: 'training' },
  { value: 'training_practice', label: 'Práctica', map: 'training' },
  { value: 'match', label: 'Partido' },
  { value: 'gym', label: 'Gimnasio' },
  { value: 'other', label: 'Otro' },
  { value: 'custom', label: 'Agregar tipo...', map: 'training' },
];
const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const STATUS_LABEL: Record<string, string> = { present: 'Presente', late: 'Tarde', absent: 'Ausente', justified: 'Justificado', pending: 'Pendiente' };

function toIsoLocal(date: string, time: string) {
  return new Date(`${date}T${time}:00`).toISOString();
}
function addMinutes(time: string, mins: number) {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(2000, 0, 1, h || 0, (m || 0) + mins);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function fmtTime(v?: string | null) {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function captureLocation(setLat: (v: string) => void, setLng: (v: string) => void) {
  if (!navigator.geolocation) { alert('Geolocalización no disponible'); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => { setLat(String(p.coords.latitude)); setLng(String(p.coords.longitude)); },
    () => alert('No se pudo obtener la ubicación. Revisa permisos de GPS.'),
    { enableHighAccuracy: true, timeout: 12000 },
  );
}

export function AttendancePage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const me = useMeContext();
  const club = me.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId);
  const divisions = club?.divisions ?? [];
  const perms = useClubPerms(clubId);
  const canRead = perms.can('attendance.read') || perms.can('attendance.manage');
  const canWrite = perms.can('attendance.manage');
  const [tab, setTab] = useState('sessions');
  const [markId, setMarkId] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [showAllDivs, setShowAllDivs] = useState(false);
  const [editSession, setEditSession] = useState<any | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [locLat, setLocLat] = useState('');
  const [locLng, setLocLng] = useState('');
  const [radiusM, setRadiusM] = useState('1000');
  const [locName, setLocName] = useState('');
  const [locId, setLocId] = useState<string>('');
  const [mapOpen, setMapOpen] = useState(false);
  const [mapTarget, setMapTarget] = useState<'create' | 'session'>('create');

  const [mode, setMode] = useState<'once' | 'recurring'>('once');
  const [title, setTitle] = useState('');
  const [sessionType, setSessionType] = useState('training');
  const [customType, setCustomType] = useState('');
  const [sessionDivision, setSessionDivision] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:30');
  const [recName, setRecName] = useState('entrenamiento fijo');
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const [validTo, setValidTo] = useState('');
  const [untilDisabled, setUntilDisabled] = useState(true);
  const [days, setDays] = useState(() => DAY_NAMES.map((_, i) => ({ enabled: i < 5, start: '18:00', end: '19:30', type: 'training' })));

  const q = useQuery({ queryKey: ['attendance', clubId], queryFn: () => attendanceApi.sessions(clubId!), enabled: !!clubId && canRead });
  const locationsQ = useQuery({ queryKey: ['attendance-locations', clubId], queryFn: () => attendanceApi.locations(clubId!), enabled: !!clubId && canRead });
  const historyQ = useQuery({ queryKey: ['attendance-records', clubId, historyId], queryFn: () => attendanceApi.records(clubId!, historyId!), enabled: !!clubId && !!historyId });
  const createSession = useMutation({
    mutationFn: async (payload: any) => {
      if (payload.kind === 'once') return attendanceApi.createSession(clubId!, payload.body);
      for (const body of payload.bodies) await attendanceApi.createSchedule(clubId!, body);
      return null;
    },
    onSuccess: (_r, payload: any) => {
      qc.invalidateQueries({ queryKey: ['attendance', clubId] });
      qc.invalidateQueries({ queryKey: ['schedules', clubId] });
      setCreateOpen(false);
    },
  });
  const createSchedule = { isPending: false, error: null as any };
  const open = useMutation({ mutationFn: (id: string) => attendanceApi.open(clubId!, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', clubId] }) });
  const close = useMutation({ mutationFn: (id: string) => attendanceApi.close(clubId!, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', clubId] }) });
  const saveSession = useMutation({ mutationFn: ({ id, body }: { id: string; body: any }) => attendanceApi.updateSession(clubId!, id, body), onSuccess: () => { qc.invalidateQueries({ queryKey: ['attendance', clubId] }); setEditSession(null); setEditOpen(false); } });

  const tenant = me.data?.tenants.find((t) => t.clubs.some((c) => c.id === clubId));
  const qrUrl = club && tenant?.slug ? `${window.location.origin}/api/v1/public/attendance/checkin?c=${encodeURIComponent(`${tenant.slug}.${club.slug}`)}` : '';
  const selectedType = TYPE_OPTIONS.find((t) => t.value === sessionType);
  const realType = (selectedType as any)?.map ?? selectedType?.value ?? 'training';
  const customTypeValue = sessionType === 'custom' ? (customType.trim() || 'Entrenamiento') : null;
  const sessionTitle = (title.trim() || (mode === 'recurring' ? recName.trim() : '') || customTypeValue || selectedType?.label || 'Sesión').trim();
  const createError = (createSession.error as any)?.data?.error?.message;

  function openCreate() {
    setSessionDivision(divisionId ?? divisions[0]?.id ?? '');
    setDate(new Date().toISOString().slice(0, 10));
    setValidFrom(new Date().toISOString().slice(0, 10));
    setLocLat(''); setLocLng(''); setRadiusM('1000'); setLocName(''); setLocId('');
    createSession.reset();
    setCreateOpen(true);
  }

  async function submitCreate() {
    const divId = sessionDivision || divisionId;
    if (!divId) return;
    const locationBody = locLat && locLng ? { locationLat: Number(locLat), locationLng: Number(locLng), geofenceRadiusMeters: Math.min(1000, Math.max(50, Number(radiusM) || 1000)), locationName: locName.trim() || null, locationId: locId || null } : {};
    if (mode === 'once') {
      const st = startTime || '18:00';
      const et = endTime || addMinutes(st, 90);
      await createSession.mutateAsync({
        kind: 'once',
        body: {
          title: sessionTitle,
          eventType: realType,
          divisionIds: [divId],
          scheduledStart: toIsoLocal(date, st),
          scheduledEnd: toIsoLocal(date, et),
          ...locationBody,
        },
      });
      return;
    }
    const selectedDays = days.map((d, i) => ({ ...d, weekday: i + 1 })).filter((d) => d.enabled);
    const bodies = selectedDays.map((d) => {
      const t = TYPE_OPTIONS.find((x) => x.value === d.type);
      const mapped = (t as any)?.map ?? t?.value ?? 'training';
      return {
        title: (recName.trim() || 'entrenamiento fijo') + (selectedDays.length > 1 ? ` (${DAY_NAMES[d.weekday - 1]})` : ''),
        eventType: mapped,
        divisionIds: [divId],
        weekdays: [d.weekday],
        startTime: d.start,
        endTime: d.end || addMinutes(d.start, 90),
        validFrom,
        ...(untilDisabled || !validTo ? {} : { validTo }),
        ...locationBody,
      };
    });
    await createSession.mutateAsync({ kind: 'recurring', bodies });
  }

  const historyRows = (historyQ.data ?? []) as any[];
  const historySession = (q.data ?? []).find((s: any) => s.id === historyId);

  return (
    <div>
      <PageHeader title="Asistencia" />
      <div className="mb-4">
        <Button variant="outline" onClick={() => setQrOpen(true)} disabled={!clubId || !qrUrl}><QrCode className="h-4 w-4 mr-2" />QR estático</Button>
      </div>
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !canRead && <EmptyState title="Sin permiso" description="No tienes permiso para ver asistencia." />}
      {clubId && canRead && (
        <>
          {!canWrite && <div className="mb-3 text-xs text-muted">Modo lectura: no tienes permiso para gestionar asistencia.</div>}
          <div className="flex gap-2 mb-4">
            {['sessions', 'schedules', 'requests'].map((t) => <Button key={t} size="sm" variant={tab === t ? 'default' : 'outline'} onClick={() => setTab(t)}>{t === 'sessions' ? 'Sesiones' : t === 'schedules' ? 'Horarios' : 'Solicitudes'}</Button>)}
          </div>

          {tab === 'sessions' && (() => {
            const now = Date.now();
            const dayStart = new Date(); dayStart.setHours(0,0,0,0);
            const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate()+1);
            const sessions = ((q.data ?? []) as any[]).filter((x) => showAllDivs || !divisionId || (Array.isArray(x.divisionIds) && x.divisionIds.includes(divisionId)));
            const isOccasional = (x: any) => !x.scheduleId;
            const isVisibleOccasional = (x: any) => isOccasional(x) && (new Date(x.scheduledEnd ?? x.scheduledStart).getTime() >= dayStart.getTime());
            const isVisibleRecurring = (x: any) => !isOccasional(x) && new Date(x.scheduledEnd ?? x.scheduledStart).getTime() >= dayStart.getTime();
            const occasionals = sessions.filter(isVisibleOccasional).sort((a,b)=>new Date(a.scheduledStart).getTime()-new Date(b.scheduledStart).getTime());
            const recurringGroups = new Map<string, any[]>();
            for (const s of sessions.filter(isVisibleRecurring)) {
              const key = s.scheduleId as string;
              const arr = recurringGroups.get(key) ?? []; arr.push(s); recurringGroups.set(key, arr);
            }
            const recurrents = Array.from(recurringGroups.values()).map((arr) => {
              arr.sort((a,b)=>new Date(a.scheduledStart).getTime()-new Date(b.scheduledStart).getTime());
              const current = arr.find((x) => new Date(x.scheduledStart).getTime() <= now && now < new Date(x.scheduledEnd ?? x.scheduledStart).getTime());
              const next = arr.find((x) => new Date(x.scheduledStart).getTime() > now) ?? arr.find((x) => new Date(x.scheduledEnd ?? x.scheduledStart).getTime() >= now) ?? arr[arr.length-1];
              return { key: next.scheduleId as string, next, current };
            }).sort((a,b)=>new Date(a.next.scheduledStart).getTime()-new Date(b.next.scheduledStart).getTime());

            const fmtNext = (iso: string) => {
              const d = new Date(iso);
              const days = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
              return `Próx: ${days[d.getDay()]} ${d.getDate()}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
            };
            const statusTag = (s: any) => {
              const st = s.status;
              const cls = st === 'open' ? 'bg-success/15 text-success' : st === 'closed' ? 'bg-muted/20 text-muted' : st === 'cancelled' ? 'bg-danger/10 text-danger' : 'bg-warning/15 text-warning';
              return <span className={`inline-flex px-2 py-0.5 rounded-sm text-[10px] font-semibold ${cls}`}>{st}</span>;
            };
            const divisionById = new Map((club?.divisions ?? []).map((d: any) => [d.id, d.name]));
            const divisionLabel = (s: any) => (s.divisionIds ?? []).map((id: string) => divisionById.get(id) ?? id.slice(0, 8)).join(', ') || 'Sin división';
            const locationLabel = (s: any) => s.locationName || (s.locationLat && s.locationLng ? `${Number(s.locationLat).toFixed(4)}, ${Number(s.locationLng).toFixed(4)}` : 'Sin ubicación');

            const applyKnownLocation = async (session: any, locationId: string) => {
              if (!clubId || !locationId) return;
              const loc = ((locationsQ.data ?? []) as any[]).find((l) => l.id === locationId);
              if (!loc) return;
              try {
                await attendanceApi.updateSession(clubId, session.id, { locationId: loc.id, locationName: loc.name, locationLat: Number(loc.locationLat), locationLng: Number(loc.locationLng), geofenceRadiusMeters: Number(loc.geofenceRadiusMeters ?? 1000) });
                if (session.scheduleId) {
                  try { await attendanceApi.updateSchedule(clubId, session.scheduleId, { locationId: loc.id, locationName: loc.name, locationLat: Number(loc.locationLat), locationLng: Number(loc.locationLng), geofenceRadiusMeters: Number(loc.geofenceRadiusMeters ?? 1000) }); } catch {}
                }
                qc.invalidateQueries({ queryKey: ['attendance', clubId] });
                qc.invalidateQueries({ queryKey: ['schedules', clubId] });
              } catch (e: any) { alert(e?.data?.error?.message ?? e?.message ?? 'No se pudo actualizar ubicación'); }
            };

            const SessionCard = ({ session, label, editableSession, showCurrent }: { session: any; label: string; editableSession: any; showCurrent?: any }) => (
              <Card key={session.id}><CardContent className="p-3 space-y-2">
                <div className="space-y-1">
                  <div className="font-semibold text-sm leading-tight">{session.title}</div>
                  <div className="text-xs text-muted">{label}</div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="inline-flex px-2 py-0.5 rounded-sm text-[10px] font-semibold bg-muted/20 text-foreground">{session.eventType}</span>
                    <span className="inline-flex px-2 py-0.5 rounded-sm text-[10px] font-semibold bg-primary/10 text-primary">{divisionLabel(session)}</span>
                    {statusTag(session)}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className="inline-flex h-8 w-8 items-center justify-center text-primary hover:opacity-80" aria-label="Ver asistencia" title="Ver asistencia" onClick={() => setHistoryId(session.id)}><Eye className="h-4 w-4" /></button>
                  <button type="button" className={`inline-flex h-8 w-8 items-center justify-center hover:opacity-80 ${!canWrite ? 'opacity-50 cursor-not-allowed' : ''}`} aria-label="Ubicación" title={canWrite ? 'Definir ubicación (mapa)' : 'Sin permiso para editar ubicación'} disabled={!canWrite} onClick={() => {
                    const target = editableSession ?? session;
                    setEditSession(target);
                    setLocLat(target.locationLat != null ? String(target.locationLat) : '');
                    setLocLng(target.locationLng != null ? String(target.locationLng) : '');
                    setRadiusM(String(target.geofenceRadiusMeters ?? 1000));
                    setLocName(target.locationName ?? '');
                    setLocId(target.locationId ?? '');
                    setMapTarget('session');
                    setEditOpen(false);
                    setMapOpen(true);
                  }}><MapPin className="h-4 w-4 text-primary" /></button>
                  {session.status === 'scheduled' && <Button size="sm" disabled={!canWrite} onClick={() => open.mutate(session.id)}>Abrir</Button>}
                  {session.status === 'open' && <><Link to={`/live/${session.id}`}><Button size="sm" variant="outline">En vivo</Button></Link><Button size="sm" variant="danger" disabled={!canWrite} onClick={() => close.mutate(session.id)}>Cerrar</Button></>}
                  {session.status === 'open' && <Button size="sm" variant="ghost" onClick={() => setMarkId(session.id)}>Marcación manual</Button>}
                  {canWrite && session.status !== 'closed' && session.status !== 'cancelled' && <button type="button" className="text-xs text-primary hover:opacity-80 underline" onClick={() => { const target = editableSession ?? session; setEditSession(target); setLocLat(target.locationLat != null ? String(target.locationLat) : ''); setLocLng(target.locationLng != null ? String(target.locationLng) : ''); setRadiusM(String(target.geofenceRadiusMeters ?? 1000)); setLocName(target.locationName ?? ''); setLocId(target.locationId ?? ''); setEditOpen(true); }}>Editar</button>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted shrink-0">Ubi:</span>
                  <select className="h-9 flex-1 min-w-0 rounded-sm border border-border bg-white px-2 text-xs" value={session.locationId ?? ''} disabled={!canWrite || !clubId} onChange={(e) => void applyKnownLocation(editableSession ?? session, e.target.value)}>
                    <option value="">{locationLabel(session)}</option>
                    {((locationsQ.data ?? []) as any[]).map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
                {showCurrent && <div className="text-[11px] text-warning">En curso ahora · ediciones aplican a la próxima sesión.</div>}
                <div className="flex items-center gap-2 flex-wrap">
                  {session.status === 'scheduled' && <Button size="sm" disabled={!canWrite} onClick={() => open.mutate(session.id)}>Abrir</Button>}
                  {session.status === 'open' && <><Link to={`/live/${session.id}`}><Button size="sm" variant="outline">En vivo</Button></Link><Button size="sm" variant="danger" disabled={!canWrite} onClick={() => close.mutate(session.id)}>Cerrar</Button></>}
                  {session.status === 'open' && <Button size="sm" variant="ghost" onClick={() => setMarkId(session.id)}>Marcación manual</Button>}
                  {canWrite && session.status !== 'closed' && session.status !== 'cancelled' && <button type="button" className="text-xs text-primary hover:opacity-80 underline" onClick={() => { const target = editableSession ?? session; setEditSession(target); setLocLat(target.locationLat != null ? String(target.locationLat) : ''); setLocLng(target.locationLng != null ? String(target.locationLng) : ''); setRadiusM(String(target.geofenceRadiusMeters ?? 1000)); setLocName(target.locationName ?? ''); setLocId(target.locationId ?? ''); setEditOpen(true); }}>Editar</button>}
                </div>
                <Dialog open={markId === session.id} onOpenChange={(o) => { if (!o) setMarkId(null); }}>
                  <DialogContent>
                    <DialogHeader title="Marcación manual" />
                    <ManualMarkSheet clubId={clubId!} sessionId={session.id} />
                  </DialogContent>
                </Dialog>
              </CardContent></Card>
            );

            return (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showAllDivs} onChange={(e) => setShowAllDivs(e.target.checked)} />Ver de todas las divisiones</label>
                <Button disabled={!canWrite} onClick={openCreate}><Cone className="h-4 w-4 mr-2" />Crear sesión</Button>
              </div>
              {q.isLoading && <div className="text-muted">Cargando...</div>}
              {!q.isLoading && occasionals.length === 0 && recurrents.length === 0 && <EmptyState title="Sin sesiones" description="Crea una sesión ocasional o recurrente." />}
              <div className="grid gap-3 grid-cols-1 items-start">
                <div className="space-y-2 min-w-0">
                  <div className="text-sm font-semibold">Ocasionales</div>
                  {occasionals.length === 0 && <div className="text-xs text-muted">Sin sesiones ocasionales.</div>}
                  {occasionals.map((s: any) => <SessionCard key={s.id} session={s} label={new Date(s.scheduledStart).toLocaleString()} editableSession={s} />)}
                </div>
                <div className="space-y-2 min-w-0">
                  <div className="text-sm font-semibold">Recurrentes</div>
                  {recurrents.length === 0 && <div className="text-xs text-muted">Sin sesiones recurrentes.</div>}
                  {recurrents.map((g) => <SessionCard key={g.key} session={g.next} label={fmtNext(g.next.scheduledStart)} editableSession={g.next} showCurrent={g.current && g.next.id !== g.current.id ? g.current : null} />)}
                </div>
              </div>
            </div>
            );
          })()}
          {tab === 'schedules' && <SchedulesPanel clubId={clubId} divisionId={divisionId} />}
          {tab === 'requests' && <RequestsPanel clubId={clubId} />}

          <Dialog open={qrOpen} onOpenChange={setQrOpen}>
            <DialogContent>
              <DialogHeader title="QR estático de asistencia" />
              <div className="flex flex-col items-center gap-3">
                <div className="bg-white p-3 rounded-md border border-border"><QRCodeSVG value={qrUrl} size={220} level="M" /></div>
                <div className="text-xs text-muted text-center break-all">{qrUrl}</div>
                <p className="text-xs text-muted text-center">Los atletas escanean este QR, inician sesión con Google y comparten su ubicación para marcar asistencia.</p>
                <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(qrUrl)}>Copiar link</Button>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={!!historyId} onOpenChange={(o) => { if (!o) setHistoryId(null); }}>
            <DialogContent className="max-w-lg">
              <DialogHeader title={`Asistencia${historySession ? ` · ${historySession.title}` : ''}`} />
              <div className="text-xs text-muted mb-2">Amarillo: tarde · Azul: justificado · Rojo: ausente/pendiente</div>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-muted border-b border-border pb-1">
                <div>Atleta</div><div>Ingreso</div>
              </div>
              <div className="max-h-[60vh] overflow-y-auto divide-y divide-border">
                {historyQ.isLoading && <div className="text-sm text-muted py-3">Cargando...</div>}
                {!historyQ.isLoading && historyRows.length === 0 && <div className="text-sm text-muted py-3">Sin registros.</div>}
                {historyRows.map((r: any) => {
                  const color = r.status === 'late' ? 'text-warning' : r.status === 'justified' ? 'text-info' : (r.status === 'absent' || r.status === 'pending') ? 'text-danger' : 'text-foreground';
                  return (
                    <div key={r.athleteId} className={`grid grid-cols-2 gap-2 py-2 text-sm ${color}`}>
                      <div className="truncate">{r.athleteName ?? r.athleteId?.slice(0, 8)}</div>
                      <div>{r.status === 'present' || r.status === 'late' ? fmtTime(r.checkedInAt) : STATUS_LABEL[r.status] ?? r.status}</div>
                    </div>
                  );
                })}
              </div>
            </DialogContent>
          </Dialog>

          <LocationPickerModal
            open={mapOpen}
            onOpenChange={setMapOpen}
            initialLat={locLat}
            initialLng={locLng}
            initialName={locName}
            initialLocationId={locId}
            radiusMeters={Number(radiusM) || 1000}
            title={mapTarget === 'session' ? 'Ubicación de la sesión (este día)' : 'Ubicación predeterminada de la sesión'}
            searchContext={[club?.city, (tenant as any)?.locale?.split('-')?.[1]].filter(Boolean).join(', ')}
            knownLocations={(locationsQ.data ?? []) as any[]}
            saving={saveSession.isPending && mapTarget === 'session'}
            onSave={async ({ lat, lng, radiusMeters, name, locationId, saveAsKnown }) => {
              setLocLat(String(lat)); setLocLng(String(lng)); setRadiusM(String(radiusMeters));
              setLocName(name ?? ''); setLocId(locationId ?? '');
              let finalLocationId = locationId ?? null;
              if (saveAsKnown && name && !finalLocationId && clubId) {
                try {
                  const created = await attendanceApi.createLocation(clubId, { name, locationLat: lat, locationLng: lng, geofenceRadiusMeters: radiusMeters });
                  finalLocationId = (created as any).id;
                  setLocId(finalLocationId ?? '');
                  qc.invalidateQueries({ queryKey: ['attendance-locations', clubId] });
                } catch { /* ignore, still save on session */ }
              }
              if (mapTarget === 'session' && editSession?.id) {
                try {
                  await saveSession.mutateAsync({ id: editSession.id, body: { locationLat: lat, locationLng: lng, geofenceRadiusMeters: radiusMeters, locationName: name ?? null, locationId: finalLocationId } });
                  setMapOpen(false);
                } catch (e: any) {
                  alert(e?.data?.error?.message ?? e?.message ?? 'No se pudo guardar la ubicación');
                }
              } else {
                setMapOpen(false);
              }
            }}
          />

          <Dialog open={editOpen} onOpenChange={(o) => { if (!o) { setEditOpen(false); setEditSession(null); } }}>
            <DialogContent className="max-w-lg">
              <DialogHeader title="Editar sesión" />
              {editSession && (
                <div className="space-y-3">
                  <div className="space-y-1"><Label>Título</Label><Input value={editSession.title ?? ''} onChange={(e) => setEditSession({ ...editSession, title: e.target.value })} /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label>Inicio</Label><Input type="datetime-local" value={editSession.scheduledStart ? new Date(editSession.scheduledStart).toISOString().slice(0,16) : ''} onChange={(e) => setEditSession({ ...editSession, scheduledStart: new Date(e.target.value).toISOString() })} /></div>
                    <div className="space-y-1"><Label>Fin</Label><Input type="datetime-local" value={editSession.scheduledEnd ? new Date(editSession.scheduledEnd).toISOString().slice(0,16) : ''} onChange={(e) => setEditSession({ ...editSession, scheduledEnd: new Date(e.target.value).toISOString() })} /></div>
                  </div>
                  <div className="space-y-1"><Label>Ubicación</Label>
                    <div className="text-xs text-muted">{locName || (locLat && locLng ? `${Number(locLat).toFixed(5)}, ${Number(locLng).toFixed(5)}` : 'Sin ubicación definida')}</div>
                    <div className="flex gap-2 flex-wrap">
                      <Button type="button" size="sm" variant="outline" onClick={() => { setMapTarget('session'); setMapOpen(true); }}><MapPin className="h-4 w-4 mr-1" />Marcar en mapa</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => { setLocLat(''); setLocLng(''); setLocName(''); setLocId(''); }}>Limpiar</Button>
                    </div>
                    <div className="text-xs text-muted">Aplica a esta sesión/día. Para recurrentes, editar aquí afecta la sesión seleccionada (la próxima).</div>
                  </div>
                  <div className="space-y-1"><Label>Radio geocerca (m, máx 1000)</Label><Input type="number" min={50} max={1000} value={radiusM} onChange={(e) => setRadiusM(e.target.value)} /></div>
                  {saveSession.error && <div className="text-sm text-danger">{(saveSession.error as any)?.data?.error?.message ?? 'Error'}</div>}
                  <Button className="w-full" disabled={saveSession.isPending} onClick={() => saveSession.mutate({ id: editSession.id, body: { title: editSession.title, scheduledStart: editSession.scheduledStart, scheduledEnd: editSession.scheduledEnd, locationLat: locLat ? Number(locLat) : null, locationLng: locLng ? Number(locLng) : null, locationName: locName || null, locationId: locId || null, geofenceRadiusMeters: radiusM ? Math.min(1000, Math.max(50, Number(radiusM))) : 1000 } })}>Guardar cambios</Button>
                </div>
              )}
            </DialogContent>
          </Dialog>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader title="Crear sesión" />
              <div className="space-y-3">
                <div className="space-y-1"><Label>División</Label>
                  <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={sessionDivision} onChange={(e) => setSessionDivision(e.target.value)}>
                    <option value="">Selecciona...</option>
                    {divisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant={mode === 'once' ? 'default' : 'outline'} onClick={() => setMode('once')}>Ocasional</Button>
                  <Button type="button" variant={mode === 'recurring' ? 'default' : 'outline'} onClick={() => setMode('recurring')}>Recurrente</Button>
                </div>

                {mode === 'once' && (<>
                  <div className="space-y-1"><Label>Título</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={selectedType?.label ?? 'Sesión'} /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label>Fecha</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
                    <div className="space-y-1"><Label>Tipo</Label>
                      <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={sessionType} onChange={(e) => setSessionType(e.target.value)}>
                        {TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                  </div>
                  {sessionType === 'custom' && <div className="space-y-1"><Label>Tipo personalizado</Label><Input value={customType} onChange={(e) => setCustomType(e.target.value)} placeholder="Ej: video, recuperación..." /></div>}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label>Inicio</Label><Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></div>
                    <div className="space-y-1"><Label>Fin (opcional)</Label><Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></div>
                  </div>
                </>)}

                {mode === 'recurring' && (<>
                  <div className="space-y-1"><Label>Nombre</Label><Input value={recName} onChange={(e) => setRecName(e.target.value)} placeholder="entrenamiento fijo" /></div>
                  <div className="space-y-2">
                    <Label>Días y horarios</Label>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {DAY_NAMES.map((name, i) => (
                        <div key={name} className="grid grid-cols-[52px_1fr_1fr] gap-2 items-center">
                          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={days[i].enabled} onChange={(e) => setDays((prev) => prev.map((d, idx) => idx === i ? { ...d, enabled: e.target.checked } : d))} />{name}</label>
                          <Input type="time" value={days[i].start} disabled={!days[i].enabled} onChange={(e) => setDays((prev) => prev.map((d, idx) => idx === i ? { ...d, start: e.target.value } : d))} />
                          <select className="h-11 w-full rounded-sm border border-border bg-white px-2 text-sm" disabled={!days[i].enabled} value={days[i].type} onChange={(e) => setDays((prev) => prev.map((d, idx) => idx === i ? { ...d, type: e.target.value } : d))}>
                            {TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label>Desde</Label><Input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} /></div>
                    <div className="space-y-1"><Label>Hasta</Label><Input type="date" value={validTo} disabled={untilDisabled} onChange={(e) => setValidTo(e.target.value)} /></div>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={untilDisabled} onChange={(e) => setUntilDisabled(e.target.checked)} />Hasta desactivar manualmente</label>
                </>)}

                <div className="space-y-1"><Label>Ubicación sesión (opcional)</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Lat" value={locLat} onChange={(e) => setLocLat(e.target.value)} />
                    <Input placeholder="Lng" value={locLng} onChange={(e) => setLocLng(e.target.value)} />
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Button type="button" size="sm" variant="outline" onClick={() => captureLocation(setLocLat, setLocLng)}>Usar mi ubicación</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => { setMapTarget('create'); setMapOpen(true); }}>📍 Marcar en mapa</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setLocLat(''); setLocLng(''); }}>Limpiar</Button>
                  </div>
                  <div className="space-y-1"><Label>Radio (m, máx 1000)</Label><Input type="number" min={50} max={1000} value={radiusM} onChange={(e) => setRadiusM(e.target.value)} /></div>
                  <div className="text-xs text-muted">Esta ubicación se usa como predeterminada (sesión ocasional o plantilla recurrente). Para un día puntual de una recurrente, abre ese día en “Sesiones” y cambia su 📍. Si no la defines, se registrará la asistencia y se resolverá por mayoría al cerrar.</div>
                </div>
                {createError && <div className="text-sm text-danger">{createError}</div>}
                <Button className="w-full" disabled={!canWrite || createSession.isPending || createSchedule.isPending || !(sessionDivision || divisionId) || (mode === 'once' ? !date || !startTime : !days.some((d) => d.enabled) || !validFrom)} onClick={() => void submitCreate()}>
                  {createSession.isPending || createSchedule.isPending ? 'Guardando...' : 'Guardar'}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
