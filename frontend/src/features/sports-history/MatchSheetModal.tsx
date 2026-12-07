import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { filesApi } from '@/api/endpoints/files';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { athletesApi } from '@/api/endpoints/athletes';
import { historyApi } from '@/api/endpoints/history';
import { competitionsApi } from '@/api/endpoints/competitions';
import { AvatarName } from '@/components/common/AvatarName';

type Tab = 'callup' | 'lineup' | 'sheet';

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const pad = (n: number) => String(n).padStart(2, '0');
const fmtWhen = (d: Date) => `${DAYS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toDateValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeValue = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

type Slot = { x: number; y: number; role: 'GK' | 'DEF' | 'MID' | 'FWD' };
const FORMATIONS: Record<string, Slot[]> = {
  '5-4-1': [
    { x: 50, y: 88, role: 'GK' },
    { x: 10, y: 70, role: 'DEF' }, { x: 30, y: 72, role: 'DEF' }, { x: 50, y: 74, role: 'DEF' }, { x: 70, y: 72, role: 'DEF' }, { x: 90, y: 70, role: 'DEF' },
    { x: 15, y: 48, role: 'MID' }, { x: 38, y: 50, role: 'MID' }, { x: 62, y: 50, role: 'MID' }, { x: 85, y: 48, role: 'MID' },
    { x: 50, y: 24, role: 'FWD' },
  ],
  '5-3-2': [
    { x: 50, y: 88, role: 'GK' },
    { x: 10, y: 70, role: 'DEF' }, { x: 30, y: 72, role: 'DEF' }, { x: 50, y: 74, role: 'DEF' }, { x: 70, y: 72, role: 'DEF' }, { x: 90, y: 70, role: 'DEF' },
    { x: 25, y: 48, role: 'MID' }, { x: 50, y: 52, role: 'MID' }, { x: 75, y: 48, role: 'MID' },
    { x: 38, y: 24, role: 'FWD' }, { x: 62, y: 24, role: 'FWD' },
  ],
  '4-4-2': [
    { x: 50, y: 88, role: 'GK' },
    { x: 15, y: 70, role: 'DEF' }, { x: 38, y: 72, role: 'DEF' }, { x: 62, y: 72, role: 'DEF' }, { x: 85, y: 70, role: 'DEF' },
    { x: 15, y: 46, role: 'MID' }, { x: 38, y: 50, role: 'MID' }, { x: 62, y: 50, role: 'MID' }, { x: 85, y: 46, role: 'MID' },
    { x: 38, y: 24, role: 'FWD' }, { x: 62, y: 24, role: 'FWD' },
  ],
  '4-3-3': [
    { x: 50, y: 88, role: 'GK' },
    { x: 15, y: 70, role: 'DEF' }, { x: 38, y: 72, role: 'DEF' }, { x: 62, y: 72, role: 'DEF' }, { x: 85, y: 70, role: 'DEF' },
    { x: 25, y: 48, role: 'MID' }, { x: 50, y: 52, role: 'MID' }, { x: 75, y: 48, role: 'MID' },
    { x: 20, y: 24, role: 'FWD' }, { x: 50, y: 20, role: 'FWD' }, { x: 80, y: 24, role: 'FWD' },
  ],
  '4-5-1': [
    { x: 50, y: 88, role: 'GK' },
    { x: 15, y: 70, role: 'DEF' }, { x: 38, y: 72, role: 'DEF' }, { x: 62, y: 72, role: 'DEF' }, { x: 85, y: 70, role: 'DEF' },
    { x: 10, y: 46, role: 'MID' }, { x: 30, y: 50, role: 'MID' }, { x: 50, y: 52, role: 'MID' }, { x: 70, y: 50, role: 'MID' }, { x: 90, y: 46, role: 'MID' },
    { x: 50, y: 24, role: 'FWD' },
  ],
  '3-4-3': [
    { x: 50, y: 88, role: 'GK' },
    { x: 25, y: 70, role: 'DEF' }, { x: 50, y: 72, role: 'DEF' }, { x: 75, y: 70, role: 'DEF' },
    { x: 15, y: 46, role: 'MID' }, { x: 38, y: 50, role: 'MID' }, { x: 62, y: 50, role: 'MID' }, { x: 85, y: 46, role: 'MID' },
    { x: 20, y: 24, role: 'FWD' }, { x: 50, y: 20, role: 'FWD' }, { x: 80, y: 24, role: 'FWD' },
  ],
  '3-5-2': [
    { x: 50, y: 88, role: 'GK' },
    { x: 25, y: 70, role: 'DEF' }, { x: 50, y: 72, role: 'DEF' }, { x: 75, y: 70, role: 'DEF' },
    { x: 10, y: 46, role: 'MID' }, { x: 30, y: 50, role: 'MID' }, { x: 50, y: 52, role: 'MID' }, { x: 70, y: 50, role: 'MID' }, { x: 90, y: 46, role: 'MID' },
    { x: 38, y: 24, role: 'FWD' }, { x: 62, y: 24, role: 'FWD' },
  ],
};
const FORMATION_NAMES = Object.keys(FORMATIONS);
export function MatchSheetModal({ clubId, matchId, onClose }: { clubId: string; matchId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const sheetQ = useQuery({ queryKey: ['sheet', clubId, matchId], queryFn: () => historyApi.sheet(clubId, matchId) });
  const [tab, setTab] = useState<Tab>('callup');
  const refresh = () => { sheetQ.refetch(); qc.invalidateQueries({ queryKey: ['matches', clubId] }); };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-4xl">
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
  const [when, setWhen] = useState<Date>(() => new Date(sheet.match?.scheduledAt ? new Date(sheet.match.scheduledAt).getTime() - 2 * 3600_000 : Date.now()));
  const datePickerRef = useRef<HTMLInputElement>(null);
  const [venue, setVenue] = useState<string>(sheet.match?.venueText ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const q = useQuery({ queryKey: ['roster', clubId, sheet.match?.divisionId], queryFn: () => athletesApi.list(clubId, { divisionId: sheet.match?.divisionId }), enabled: !!sheet.match?.divisionId });
  const activePlayers = useMemo(() => (q.data ?? []).filter((a: any) => a.status !== 'inactive'), [q.data]);
  const save = useMutation({
    mutationFn: async () => {
      const rosterById = new Map(activePlayers.map((a: any) => [a.id, a]));
      await historyApi.putCallups(clubId, matchId, [...selected].map((id) => {
        const a: any = rosterById.get(id);
        return { athleteId: id, jerseyNumber: a?.rosterEntry?.jerseyNumber ?? undefined };
      }));
      await downloadCallupImage(sheet, activePlayers, selected, when, venue);
    },
    onSuccess: onSaved,
  });
  const toggle = (id: string) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else if (n.size < Number(count)) n.add(id); return n; });
  const onPickDate = (iso: string) => {
    if (!iso) return;
    const [y, m, d] = iso.split('-').map(Number);
    setWhen((prev) => new Date(y, (m ?? 1) - 1, d ?? 1, prev.getHours(), prev.getMinutes(), 0, 0));
  };
  const onPickTime = (t: string) => {
    if (!t) return;
    const [h, mi] = t.split(':').map(Number);
    setWhen((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate(), h ?? 0, mi ?? 0, 0, 0));
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1"><Label>Convocar</Label><Input type="number" value={count} onChange={(e) => setCount(e.target.value)} /></div>
        <div className="space-y-1"><Label>Lugar</Label><Input placeholder="cancha A" value={venue} onChange={(e) => setVenue(e.target.value)} /></div>
      </div>
      <div className="space-y-1">
        <Label>Fecha y hora</Label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input readOnly value={fmtWhen(when)} className="pr-12 cursor-pointer capitalize" onClick={() => datePickerRef.current?.showPicker?.() ?? datePickerRef.current?.click()} />
            <button type="button" className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-muted" onClick={() => datePickerRef.current?.showPicker?.() ?? datePickerRef.current?.click()} aria-label="Elegir fecha">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </button>
            <input ref={datePickerRef} type="date" className="absolute h-0 w-0 opacity-0 pointer-events-none" tabIndex={-1} value={toDateValue(when)} onChange={(e) => onPickDate(e.target.value)} />
          </div>
          <Input type="time" value={toTimeValue(when)} onChange={(e) => onPickTime(e.target.value)} className="w-[120px] shrink-0" aria-label="Hora" />
        </div>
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
  const [formation, setFormation] = useState<string>('4-3-3');
  const slots = FORMATIONS[formation] ?? FORMATIONS['4-3-3'];
  const activeCallups = useMemo(() => (sheet.callups ?? []).filter((c: any) => c.athleteStatus !== 'inactive'), [sheet.callups]);
  const [assignments, setAssignments] = useState<Record<number, string>>(() => {
    const m: Record<number, string> = {};
    for (const c of activeCallups) {
      if (c.isStarter && typeof c.slotIndex === 'number') m[c.slotIndex] = c.athleteId;
    }
    return m;
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const dragRef = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const assignedIds = new Set(Object.values(assignments));
  const bench = activeCallups.filter((c: any) => !assignedIds.has(c.athleteId));

  const place = (athleteId: string, idx: number) => {
    setAssignments((prev) => {
      const next: Record<number, string> = { ...prev };
      const from = Object.keys(next).find((k) => next[Number(k)] === athleteId);
      const occupant = next[idx];
      if (from !== undefined && Number(from) === idx) return next;
      if (from !== undefined) delete next[Number(from)];
      if (occupant && from !== undefined) next[Number(from)] = occupant;
      next[idx] = athleteId;
      return next;
    });
    setPicked(null);
  };
  const unassign = (athleteId: string) => {
    setAssignments((prev) => { const n: Record<number, string> = {}; for (const [k, v] of Object.entries(prev)) if (v !== athleteId) n[Number(k)] = v; return n; });
    setPicked(null);
  };
  const startDrag = (e: React.PointerEvent, athleteId: string) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const d = { id: athleteId, x: e.clientX, y: e.clientY, moved: false };
    dragRef.current = d; setDrag(d); setPicked(athleteId);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    const nd = { id: d.id, x: e.clientX, y: e.clientY, moved };
    dragRef.current = nd; setDrag(nd); if (moved) e.preventDefault();
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch {}
    if (d.moved) {
      suppressClickRef.current = true;
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const slotEl = el?.closest('[data-slot-idx]') as HTMLElement | null;
      const benchEl = el?.closest('[data-bench]');
      if (slotEl?.dataset.slotIdx != null) place(d.id, Number(slotEl.dataset.slotIdx));
      else if (benchEl) unassign(d.id);
      else setPicked(null);
      setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
    dragRef.current = null; setDrag(null);
  };
  const onSlotClick = (idx: number) => {
    if (suppressClickRef.current) return;
    const occupant = assignments[idx];
    if (picked && !dragRef.current?.moved) { place(picked, idx); return; }
    if (occupant) { unassign(occupant); setPicked(occupant); }
  };
  const onBenchClick = (athleteId: string) => { if (suppressClickRef.current) return; setPicked((p) => (p === athleteId ? null : athleteId)); };

  const save = useMutation({
    mutationFn: () => historyApi.putCallups(clubId, matchId, activeCallups.map((c: any) => {
      const slotEntry = Object.entries(assignments).find(([, v]) => v === c.athleteId);
      const isStarter = !!slotEntry;
      return { athleteId: c.athleteId, isStarter, slotIndex: isStarter ? Number(slotEntry![0]) : undefined, jerseyNumber: c.jerseyNumber ?? undefined };
    })),
    onSuccess: onSaved,
  });

  const playerOf = (id: string) => activeCallups.find((x: any) => x.athleteId === id);
  const nameOf = (id: string) => { const c = playerOf(id); const full = [c?.firstName, c?.lastName].filter(Boolean).join(' '); return full || `#${c?.jerseyNumber ?? '-'}`; };
  const dragPlayer = drag ? playerOf(drag.id) : null;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>Formación</Label>
        <select className="h-11 w-full max-w-xs rounded-sm border border-border bg-white px-2" value={formation} onChange={(e) => { setFormation(e.target.value); setAssignments({}); setPicked(null); }}>
          {FORMATION_NAMES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-4">
        <div className="relative w-full overflow-hidden rounded-sm border border-border bg-green-800" style={{ aspectRatio: '2 / 3' }}>
          <img src="/img/futbol.jpg" alt="Cancha" className="absolute inset-0 h-full w-full object-cover opacity-80 pointer-events-none" />
          {slots.map((s, idx) => {
            const id = assignments[idx];
            const p = id ? playerOf(id) : null;
            const initials = `${p?.firstName?.[0] ?? ''}${p?.lastName?.[0] ?? ''}`.toUpperCase() || '•';
            const jersey = p?.jerseyNumber ?? (id ? '?' : null);
            const isTarget = !!picked && !id;
            const isDragging = !!drag && drag.id === id && drag.moved;
            return (
              <div key={idx} data-slot-idx={idx} onClick={() => onSlotClick(idx)}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer"
                style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                <div onPointerDown={(e) => { if (id) startDrag(e, id); }} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
                  className={`relative h-12 w-12 sm:h-14 sm:w-14 rounded-full border-2 shadow overflow-visible ${id ? 'border-white cursor-grab active:cursor-grabbing' : isTarget ? 'border-primary bg-primary/25 ring-2 ring-primary/40' : 'border-white/90 bg-white/70'}`}
                  style={{ touchAction: id ? 'none' : 'auto', opacity: isDragging ? 0.35 : 1 }} title={id ? nameOf(id) : s.role}>
                  <div className={`h-full w-full rounded-full overflow-hidden flex items-center justify-center text-[10px] font-bold ${id ? 'bg-slate-700 text-white' : 'text-slate-700'}`}>
                    {id ? (p?.avatarUrl ? <img src={p.avatarUrl} alt="" className="h-full w-full object-cover pointer-events-none" draggable={false} /> : <span className="text-sm pointer-events-none select-none">{initials}</span>) : <span className="select-none">{s.role}</span>}
                  </div>
                  {id && <span className="absolute -top-1 -right-1 min-w-[20px] rounded-full bg-amber-400 px-1 text-center text-[10px] font-bold leading-5 text-slate-900 shadow pointer-events-none">{jersey ?? '-'}</span>}
                </div>
                {id && <span className="mt-1 max-w-[86px] truncate rounded bg-black/65 px-1 text-[10px] leading-4 text-white pointer-events-none select-none">{nameOf(id)}</span>}
              </div>
            );
          })}
        </div>
        <div className="space-y-2" data-bench="1">
          <div className="text-xs font-medium text-muted">{picked ? 'Toca una posición en la cancha para ubicarlo (o arrastra)' : 'Convocados (arrastra la foto o toca para ubicar)'}</div>
          <div className="max-h-[420px] overflow-y-auto rounded-sm border border-border bg-white p-2">
            <div className="grid grid-cols-3 gap-2">
              {bench.map((c: any) => {
                const name = [c.firstName, c.lastName].filter(Boolean).join(' ') || c.athleteId.slice(0, 8);
                const selected = picked === c.athleteId;
                const isDragging = !!drag && drag.id === c.athleteId && drag.moved;
                return (
                  <button type="button" key={c.athleteId} onClick={() => onBenchClick(c.athleteId)}
                    className={`flex flex-col items-center gap-1 rounded-sm border p-2 text-center ${selected ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border bg-white'}`}
                    style={{ opacity: isDragging ? 0.35 : 1 }}>
                    <div className="relative" onPointerDown={(e) => startDrag(e, c.athleteId)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} style={{ touchAction: 'none' }}>
                      <div className="h-11 w-11 rounded-full overflow-hidden bg-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700 cursor-grab active:cursor-grabbing">
                        {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover pointer-events-none" draggable={false} /> : <span className="pointer-events-none select-none">{`${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() || '?'}</span>}
                      </div>
                      <span className="absolute -top-1 -right-1 min-w-[18px] rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-4 text-slate-900 shadow pointer-events-none">{c.jerseyNumber ?? '-'}</span>
                    </div>
                    <span className="w-full truncate text-[10px] leading-tight select-none">{name}</span>
                  </button>
                );
              })}
            </div>
            {bench.length === 0 && <div className="text-xs text-muted py-4 text-center">Todos ubicados en cancha.</div>}
            {activeCallups.length === 0 && <div className="text-xs text-muted py-4 text-center">Convoca jugadores activos primero.</div>}
          </div>
          {picked && !drag?.moved && <div className="text-[11px] text-primary">Seleccionado: {nameOf(picked)}. Toca una posición en la cancha.</div>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{Object.keys(assignments).length}/{slots.length} titulares ubicados</span>
        <Button size="sm" disabled={save.isPending || activeCallups.length === 0} onClick={() => save.mutate()}>Guardar alineación</Button>
      </div>

      {drag && drag.moved && dragPlayer && createPortal(
        <div className="fixed z-[9999] pointer-events-none" style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, -50%)' }}>
          <div className="relative h-14 w-14 rounded-full border-2 border-white shadow-lg overflow-visible bg-slate-700">
            <div className="h-full w-full rounded-full overflow-hidden flex items-center justify-center text-white font-bold">
              {dragPlayer.avatarUrl ? <img src={dragPlayer.avatarUrl} alt="" className="h-full w-full object-cover" /> : <span>{`${dragPlayer.firstName?.[0] ?? ''}${dragPlayer.lastName?.[0] ?? ''}`.toUpperCase() || '?'}</span>}
            </div>
            <span className="absolute -top-1 -right-1 min-w-[20px] rounded-full bg-amber-400 px-1 text-center text-[10px] font-bold leading-5 text-slate-900 shadow">{dragPlayer.jerseyNumber ?? '-'}</span>
          </div>
        </div>,
        document.body
      )}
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
      <div className="text-xs text-muted">Minuto actual: {minute}' · eventos: {sheet.events?.length ?? 0} · convocados: {callups.length}</div>
    </div>
  );
}

async function downloadCallupImage(sheet: any, athletes: any[], selected: Set<string>, when: Date, venue: string) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 1600;
  const g = c.getContext('2d')!;
  const primary = sheet.club?.primaryColor || '#059669';
  const secondary = sheet.club?.secondaryColor || '#0F172A';
  const clubName = sheet.club?.name ?? sheet.match?.homeName ?? 'Mi club';
  const home = sheet.match?.homeName ?? '';
  const away = sheet.match?.awayName ?? '';
  const rival = home && home !== clubName ? home : (away && away !== clubName ? away : (away || home || 'Rival'));

  g.fillStyle = '#0B1220'; g.fillRect(0, 0, 1200, 1600);
  g.fillStyle = primary; g.fillRect(0, 0, 1200, 240);
  g.fillStyle = secondary; g.fillRect(0, 220, 1200, 20);

  let logoDrawn = false;
  const logoFileId = sheet.club?.logoFileId;
  if (logoFileId) {
    try {
      const { url } = await filesApi.url(logoFileId);
      const img = await loadImage(url);
      g.save();
      g.beginPath(); g.arc(120, 120, 70, 0, Math.PI * 2); g.closePath(); g.clip();
      g.drawImage(img, 50, 50, 140, 140);
      g.restore();
      g.strokeStyle = '#FFFFFF'; g.lineWidth = 4; g.beginPath(); g.arc(120, 120, 70, 0, Math.PI * 2); g.stroke();
      logoDrawn = true;
    } catch { /* ignore */ }
  }
  if (!logoDrawn) {
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.beginPath(); g.arc(120, 120, 70, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#FFFFFF'; g.font = 'bold 44px Inter, sans-serif'; g.textAlign = 'center'; g.fillText((clubName[0] ?? 'C').toUpperCase(), 120, 134); g.textAlign = 'left';
  }

  g.fillStyle = '#FFFFFF'; g.font = 'bold 52px Inter, sans-serif';
  g.fillText('CONVOCATORIA', 220, 95);
  g.font = 'bold 36px Inter, sans-serif';
  g.fillText(clubName + ' vs ' + rival, 220, 150);
  g.font = '24px Inter, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.fillText(fmtWhen(when) + '   ·   ' + (venue || (sheet.match?.venueText ?? '')), 220, 195);

  const list = athletes.filter((a) => selected.has(a.id)).sort((a, b) => (a.rosterEntry?.jerseyNumber ?? 999) - (b.rosterEntry?.jerseyNumber ?? 999));
  const photos = await Promise.all(list.map(async (a) => {
    const src = a.avatarUrl ?? a.photoUrl ?? null;
    if (!src) return null;
    try { return await loadImage(src); } catch { return null; }
  }));

  list.forEach((a, i) => {
    const col = i % 2; const row = Math.floor(i / 2); const x = 60 + col * 560; const y = 290 + row * 150;
    g.fillStyle = 'rgba(255,255,255,0.06)'; roundRect(g, x, y, 520, 120, 14); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1; g.stroke();

    const img = photos[i];
    g.save();
    g.beginPath(); g.arc(x + 62, y + 60, 44, 0, Math.PI * 2); g.closePath(); g.clip();
    if (img) {
      g.drawImage(img, x + 18, y + 16, 88, 88);
    } else {
      g.fillStyle = primary; g.fillRect(x + 18, y + 16, 88, 88);
      g.fillStyle = '#FFFFFF'; g.font = 'bold 30px Inter, sans-serif'; g.textAlign = 'center';
      g.fillText(((a.firstName?.[0] ?? '').toUpperCase() + (a.lastName?.[0] ?? '').toUpperCase()), x + 62, y + 70);
      g.textAlign = 'left';
    }
    g.restore();
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.beginPath(); g.arc(x + 62, y + 60, 44, 0, Math.PI * 2); g.stroke();

    const jersey = a.rosterEntry?.jerseyNumber;
    g.fillStyle = '#F59E0B'; roundRect(g, x + 88, y + 78, 48, 30, 8); g.fill();
    g.fillStyle = '#111827'; g.font = 'bold 20px Inter, sans-serif'; g.textAlign = 'center';
    g.fillText('#' + (jersey ?? '-'), x + 112, y + 100); g.textAlign = 'left';

    g.fillStyle = '#FFFFFF'; g.font = 'bold 28px Inter, sans-serif';
    g.fillText(((a.firstName ?? '') + ' ' + (a.lastName ?? '')).trim(), x + 150, y + 58);
    g.fillStyle = 'rgba(255,255,255,0.65)'; g.font = '20px Inter, sans-serif';
    g.fillText('Convocado', x + 150, y + 90);
  });

  g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = '20px Inter, sans-serif';
  g.fillText(list.length + ' jugadores convocados', 60, 1540);

  const a = document.createElement('a'); a.download = 'convocatoria-' + clubName.replace(/s+/g,'-').toLowerCase() + '.png'; a.href = c.toDataURL('image/png'); a.click();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
