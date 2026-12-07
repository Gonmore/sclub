import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { athletesApi } from '@/api/endpoints/athletes';
import { historyApi } from '@/api/endpoints/history';
import { competitionsApi } from '@/api/endpoints/competitions';
import { AvatarName } from '@/components/common/AvatarName';

type Tab = 'callup' | 'lineup' | 'sheet';

export function MatchSheetModal({ clubId, matchId, onClose }: { clubId: string; matchId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const sheetQ = useQuery({ queryKey: ['sheet', clubId, matchId], queryFn: () => historyApi.sheet(clubId, matchId) });
  const [tab, setTab] = useState<Tab>('callup');
  const refresh = () => { sheetQ.refetch(); qc.invalidateQueries({ queryKey: ['matches', clubId] }); };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader title="Preparar partido" />
        <div className="flex gap-2 mb-3">
          {([['callup', 'Convocar'], ['lineup', 'Alineación'], ['sheet', 'Planilla']] as const).map(([k, l]) => (
            <Button key={k} size="sm" variant={tab === k ? 'default' : 'outline'} onClick={() => setTab(k)}>{l}</Button>
          ))}
        </div>
        {sheetQ.data && <>
          {tab === 'callup' && <CallupTab clubId={clubId} matchId={matchId} sheet={sheetQ.data} onSaved={refresh} />}
          {tab === 'lineup' && <LineupTab clubId={clubId} matchId={matchId} sheet={sheetQ.data} onSaved={refresh} />}
          {tab === 'sheet' && <PlanillaTab clubId={clubId} matchId={matchId} sheet={sheetQ.data} onSaved={refresh} />}
        </>}
      </DialogContent>
    </Dialog>
  );
}

function CallupTab({ clubId, matchId, sheet, onSaved }: any) {
  const max = sheet.discipline?.maxCallups ?? 18;
  const [count, setCount] = useState(String(Math.min(max, 18)));
  const [dt, setDt] = useState(() => {
    const d = new Date(sheet.match?.scheduledAt ? new Date(sheet.match.scheduledAt).getTime() - 2 * 3600_000 : Date.now());
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}-${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const datePickerRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const q = useQuery({ queryKey: ['roster', clubId, sheet.match?.divisionId], queryFn: () => athletesApi.list(clubId, { divisionId: sheet.match?.divisionId }), enabled: !!sheet.match?.divisionId });
  const activePlayers = useMemo(() => (q.data ?? []).filter((a: any) => a.status !== 'inactive'), [q.data]);
  const save = useMutation({
    mutationFn: async () => {
      await historyApi.putCallups(clubId, matchId, [...selected].map((id) => ({ athleteId: id })));
      downloadCallupImage(sheet, activePlayers, selected);
    },
    onSuccess: onSaved,
  });
  const toggle = (id: string) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else if (n.size < Number(count)) n.add(id); return n; });
  const pad = (n: number) => String(n).padStart(2, '0');
  const onPickDate = (iso: string) => {
    if (!iso) return;
    const d = new Date(`${iso}T00:00:00`);
    const time = dt.includes('-') ? dt.split('-').slice(1).join('-') : '00:00';
    setDt(`${pad(d.getDate())}/${pad(d.getMonth() + 1)}-${time || '00:00'}`);
  };
  const pickerValue = (() => {
    const m = dt.match(/^(\d{1,2})\/(\d{1,2})/);
    if (!m) return '';
    const y = new Date().getFullYear();
    return `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  })();
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="space-y-1"><Label>Convocar</Label><Input type="number" value={count} onChange={(e) => setCount(e.target.value)} /></div>
        <div className="space-y-1">
          <Label>Fecha/hora</Label>
          <div className="relative">
            <Input placeholder="DD/MM-hh:mm" value={dt} onChange={(e) => setDt(e.target.value)} className="pr-12" />
            <button type="button" className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-muted" onClick={() => datePickerRef.current?.showPicker?.() ?? datePickerRef.current?.click()} aria-label="Elegir fecha">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </button>
            <input ref={datePickerRef} type="date" className="absolute h-0 w-0 opacity-0 pointer-events-none" tabIndex={-1} value={pickerValue} onChange={(e) => onPickDate(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1"><Label>Lugar</Label><Input placeholder="cancha A" defaultValue={sheet.match?.venueText ?? ''} /></div>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-72 overflow-y-auto">
        {activePlayers.map((a: any) => (
          <button key={a.id} onClick={() => toggle(a.id)} className={`rounded-sm border p-2 flex flex-col items-center gap-1 ${selected.has(a.id) ? 'border-primary bg-primary/10' : 'border-border'}`}>
            <AvatarName firstName={a.firstName} lastName={a.lastName} avatarUrl={a.avatarUrl} size={36} />
            <span className="text-xs font-medium">#{a.rosterEntry?.jerseyNumber ?? '-'}</span>
            <span className="text-[10px] truncate w-full text-center">{a.firstName} {a.lastName}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted">{selected.size}/{count} convocados</span>
        <Button size="sm" disabled={save.isPending || selected.size === 0} onClick={() => save.mutate()}>Guardar convocatoria</Button>
      </div>
    </div>
  );
}

function LineupTab({ clubId, matchId, sheet, onSaved }: any) {
  const [formation, setFormation] = useState(sheet.discipline?.formations?.[0]?.name ?? '');
  const activeCallups = useMemo(() => (sheet.callups ?? []).filter((c: any) => c.athleteStatus !== 'inactive'), [sheet.callups]);
  const [starters, setStarters] = useState<Set<string>>(new Set(activeCallups.filter((c: any) => c.isStarter).map((c: any) => c.athleteId)));
  const save = useMutation({
    mutationFn: () => historyApi.putCallups(clubId, matchId, activeCallups.map((c: any, i: number) => ({ athleteId: c.athleteId, isStarter: starters.has(c.athleteId), slotIndex: starters.has(c.athleteId) ? i : undefined }))),
    onSuccess: onSaved,
  });
  const toggle = (id: string) => setStarters((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Formación</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={formation} onChange={(e) => setFormation(e.target.value)}>
          {(sheet.discipline?.formations ?? []).map((f: any) => <option key={f.name} value={f.name}>{f.name}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {activeCallups.map((c: any) => (
          <button key={c.id} onClick={() => toggle(c.athleteId)} className={`rounded-sm border p-2 text-left text-sm ${starters.has(c.athleteId) ? 'border-primary bg-primary/10' : 'border-border'}`}>
            #{c.jerseyNumber ?? '-'} {c.athleteId.slice(0, 8)} {starters.has(c.athleteId) ? '★' : ''}
          </button>
        ))}
      </div>
      {activeCallups.length === 0 && <div className="text-sm text-muted">Convoca jugadores activos primero.</div>}
      <div className="flex justify-end"><Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Guardar alineación</Button></div>
    </div>
  );
}

function PlanillaTab({ clubId, matchId, sheet, onSaved }: any) {
  const [running, setRunning] = useState(false);
  const [sec, setSec] = useState(0);
  const ref = useRef<any>(null);
  useEffect(() => { if (running) ref.current = setInterval(() => setSec((s) => s + 1), 1000); return () => clearInterval(ref.current); }, [running]);
  const minute = Math.floor(sec / 60);
  const ev = sheet.discipline?.eventTypes ?? [];
  const callups = useMemo(() => (sheet.callups ?? []).filter((c: any) => c.athleteStatus !== 'inactive'), [sheet.callups]);
  const add = useMutation({
    mutationFn: (e: any) => historyApi.addEvent(clubId, matchId, { id: crypto.randomUUID(), eventTypeId: e.eventTypeId, period: e.period ?? '1H', minute: e.minute ?? minute, teamSide: e.teamSide ?? 'own', athleteId: e.athleteId, relatedAthleteId: e.relatedAthleteId }),
    onSuccess: onSaved,
  });
  const evType = (code: string) => ev.find((x: any) => x.code === code);
  const goal = () => { const scorer = prompt('Goleador (id)'); const assist = prompt('Asistente (id, opcional)'); const play = prompt('Jugada'); add.mutate({ eventTypeId: evType('goal')?.id, athleteId: scorer || undefined, relatedAthleteId: assist || undefined, notes: play || undefined }); };
  const own = () => { const play = prompt('Jugada'); add.mutate({ eventTypeId: evType('own_goal')?.id, notes: play || undefined }); };
  const card = (code: string) => { const p = prompt('Jugador (id)'); add.mutate({ eventTypeId: evType(code)?.id, athleteId: p || undefined, teamSide: 'own' }); };
  const sub = () => { const inP = prompt('Entra (id)'); const outP = prompt('Sale (id)'); add.mutate({ eventTypeId: evType('substitution')?.id, athleteId: inP || undefined, relatedAthleteId: outP || undefined, teamSide: 'own' }); };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-center">
        <svg width="140" height="140" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#E2E8F0" strokeWidth="2" />
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#059669" strokeWidth="2" strokeDasharray={`${(sec % 3600) / 36} 100`} transform="rotate(-90 18 18)" />
          <text x="18" y="20" textAnchor="middle" className="fill-slate-900" fontSize="6">{minute}:{String(sec % 60).padStart(2, '0')}</text>
        </svg>
      </div>
      <div className="flex justify-center gap-2">
        <Button size="sm" onClick={() => { setRunning(true); competitionsApi.setMatchdayStatus(clubId, sheet.match?.competitionId, 0, 'in_progress').catch(() => {}); }}>Iniciar</Button>
        <Button size="sm" variant="outline" onClick={() => setRunning(false)}>Pausar</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" onClick={goal}>Gol a favor</Button>
        <Button size="sm" variant="outline" onClick={own}>Gol en contra</Button>
        <Button size="sm" variant="outline" onClick={sub}>Sustitución</Button>
        <Button size="sm" variant="outline" onClick={() => card('yellow_card')}>Amarilla</Button>
        <Button size="sm" variant="outline" onClick={() => card('red_card')}>Roja</Button>
      </div>
      <div className="text-xs text-muted">Minuto actual: {minute}' · eventos: {sheet.events?.length ?? 0}</div>
    </div>
  );
}

function downloadCallupImage(sheet: any, athletes: any[], selected: Set<string>) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 1600;
  const g = c.getContext('2d')!;
  const primary = sheet.match?.primaryColor || '#059669';
  g.fillStyle = '#0F172A'; g.fillRect(0, 0, 1200, 1600);
  g.fillStyle = primary; g.fillRect(0, 0, 1200, 220);
  g.fillStyle = '#FFFFFF'; g.font = 'bold 64px Inter, sans-serif'; g.fillText('LISTA DE CONVOCADOS', 60, 120);
  g.font = '32px Inter, sans-serif'; g.fillText(`${sheet.match?.homeName ?? ''} vs ${sheet.match?.awayName ?? ''}`, 60, 180);
  g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.strokeRect(880, 60, 280, 140);
  g.font = '24px Inter, sans-serif'; g.fillText(sheet.match?.scheduledAt?.slice(0, 16) ?? '', 900, 110); g.fillText(sheet.match?.venueText ?? '', 900, 150);
  const list = athletes.filter((a) => selected.has(a.id)).sort((a, b) => (a.rosterEntry?.jerseyNumber ?? 0) - (b.rosterEntry?.jerseyNumber ?? 0));
  list.forEach((a, i) => {
    const col = i % 2; const row = Math.floor(i / 2); const x = 60 + col * 560; const y = 300 + row * 150;
    g.fillStyle = primary; g.beginPath(); g.arc(x + 50, y + 50, 50, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#FFFFFF'; g.font = 'bold 28px Inter, sans-serif'; g.fillText(a.firstName?.[0] ?? '', x + 40, y + 60);
    g.fillStyle = '#F59E0B'; g.fillRect(x + 80, y + 70, 40, 24); g.fillStyle = '#0F172A'; g.font = '18px Inter'; g.fillText(`#${a.rosterEntry?.jerseyNumber ?? '-'}`, x + 84, y + 88);
    g.fillStyle = '#FFFFFF'; g.font = '24px Inter'; g.fillText(`${a.firstName} ${a.lastName}`, x + 140, y + 60);
  });
  const a = document.createElement('a'); a.download = 'convocados.png'; a.href = c.toDataURL('image/png'); a.click();
}