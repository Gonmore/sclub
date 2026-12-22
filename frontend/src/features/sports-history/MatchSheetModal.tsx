import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { filesApi } from '@/api/endpoints/files';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ArrowDown, RectangleVertical } from 'lucide-react';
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
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDateValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeValue = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

type Slot = { x: number; y: number; role: 'GK' | 'DEF' | 'MID' | 'FWD' };
export const FORMATIONS: Record<string, Slot[]> = {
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
  const [autoTab, setAutoTab] = useState(false);
  useEffect(() => {
    if (autoTab || !sheetQ.data) return;
    const m = sheetQ.data.match;
    const start = m?.scheduledAt ? new Date(m.scheduledAt).getTime() : NaN;
    const now = Date.now();
    const inWindow = Number.isFinite(start) && now >= start - 30 * 60_000 && now <= start + 3 * 60 * 60_000;
    if (m?.status === 'live' || inWindow) setTab('sheet');
    setAutoTab(true);
  }, [sheetQ.data, autoTab]);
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
  const isInjured = (a: any) => a.injuryStatus === 'active';
  const isRehab = (a: any) => a.injuryStatus === 'rehab';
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
  const toggle = (id: string) => {
    const a = activePlayers.find((x: any) => x.id === id);
    if (a && isInjured(a)) return;
    setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else if (n.size < Number(count)) n.add(id); return n; });
  };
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
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label>Convocar</Label><Input type="number" value={count} onChange={(e) => setCount(e.target.value)} /></div>
        <div className="space-y-1"><Label>Lugar</Label><Input placeholder="cancha A" value={venue} onChange={(e) => setVenue(e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label>Fecha</Label>
          <div className="relative">
            <Input readOnly value={`${String(when.getDate()).padStart(2, '0')}/${String(when.getMonth() + 1).padStart(2, '0')}/${when.getFullYear()}`} className="pr-12 cursor-pointer" onClick={() => datePickerRef.current?.showPicker?.() ?? datePickerRef.current?.click()} />
            <button type="button" className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-muted" onClick={() => datePickerRef.current?.showPicker?.() ?? datePickerRef.current?.click()} aria-label="Elegir fecha">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </button>
            <input ref={datePickerRef} type="date" className="sr-only" value={isoDate(when)} onChange={(e) => onPickDate(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1">
          <Label>Hora</Label>
          <div className="flex items-center gap-2">
            <select className="h-11 w-full rounded-sm border border-border bg-white px-2 text-sm" value={String(when.getHours()).padStart(2, '0')} onChange={(e) => { const h = Number(e.target.value); setWhen((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate(), h, prev.getMinutes(), 0, 0)); }}>
              {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
            <span className="text-muted font-semibold">:</span>
            <select className="h-11 w-full rounded-sm border border-border bg-white px-2 text-sm" value={['00','15','30','45'].reduce((a,b)=> Math.abs(Number(b)-when.getMinutes()) < Math.abs(Number(a)-when.getMinutes()) ? b : a, '00')} onChange={(e) => { const mi = Number(e.target.value); setWhen((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate(), prev.getHours(), mi, 0, 0)); }}>
              {['00','15','30','45'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-72 overflow-y-auto">
        {activePlayers.map((a: any) => {
          const injured = isInjured(a);
          const rehab = isRehab(a);
          return (
          <button key={a.id} onClick={() => toggle(a.id)} disabled={injured} title={injured ? `Lesionado${a.injuryLabel ? `: ${a.injuryLabel}` : ''}. No convocable.` : rehab ? `En rehabilitación${a.injuryLabel ? `: ${a.injuryLabel}` : ''}. Convocable, no recomendado.` : undefined} className={`relative rounded-sm border p-2 flex flex-col items-center gap-1 ${selected.has(a.id) ? 'border-primary bg-primary/10' : 'border-border'} ${injured ? 'opacity-50 cursor-not-allowed' : ''}`}>
            {(injured || rehab) && <span className={`absolute top-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${injured ? 'bg-danger/15 text-danger' : 'bg-success/15 text-success'}`}>+</span>}
            <AvatarName firstName={a.firstName} lastName={a.lastName} avatarUrl={a.avatarUrl} size={36} />
            <span className="text-xs font-medium">#{a.rosterEntry?.jerseyNumber ?? '-'}</span>
            <span className="text-[10px] truncate w-full text-center">{a.firstName} {a.lastName}</span>
            {rehab && <span className="text-[9px] text-success">Rehab</span>}
          </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs text-muted">{selected.size}/{count} convocados · <span className="text-danger">+ roja</span> no convocable · <span className="text-success">+ verde</span> rehab (no recomendado)</span>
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
  const touchDevice = typeof window !== 'undefined' && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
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
  const pointerRef = useRef<{ id: string; startX: number; startY: number; timer: number; longPressed: boolean; moved: boolean; pointerId: number; touch: boolean; where: 'bench' | 'slot' } | null>(null);
  const [touchDragging, setTouchDragging] = useState(false);
  const LONG_PRESS_MS = 150;
  const autoScrollRef = useRef<number | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  function scrollableAncestor(el: HTMLElement | null): HTMLElement | null {
    let node = el;
    while (node && node !== document.body) {
      const style = window.getComputedStyle(node);
      if ((node.scrollHeight > node.clientHeight + 1) && /(auto|scroll)/.test(style.overflowY)) return node;
      node = node.parentElement;
    }
    return document.scrollingElement as HTMLElement | null;
  }

  function startAutoScroll(x: number, y: number) {
    lastPointerRef.current = { x, y };
    if (autoScrollRef.current != null) return;
    autoScrollRef.current = window.setInterval(() => {
      const lp = lastPointerRef.current;
      if (!lp) return;
      const scroller = scrollableAncestor(document.elementFromPoint(lp.x, lp.y) as HTMLElement | null);
      if (!scroller) return;
      if (lp.y < 80) scroller.scrollTop -= 20;
      else if (lp.y > window.innerHeight - 80) scroller.scrollTop += 20;
    }, 16);
  }

  function stopAutoScroll() {
    if (autoScrollRef.current != null) {
      window.clearInterval(autoScrollRef.current);
      autoScrollRef.current = null;
    }
  }

  function dropAt(clientX: number, clientY: number) {
    const d = dragRef.current;
    if (!d) return false;
    suppressClickRef.current = true;
    const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const slotEl = el?.closest('[data-slot-idx]') as HTMLElement | null;
    const benchEl = el?.closest('[data-bench]');
    if (slotEl?.dataset.slotIdx != null) place(d.id, Number(slotEl.dataset.slotIdx));
    else if (benchEl) unassign(d.id);
    else setPicked(null);
    setTimeout(() => { suppressClickRef.current = false; }, 0);
    return true;
  }

  function beginPointer(e: React.PointerEvent, athleteId: string, where: 'bench' | 'slot') {
    if (e.button !== 0) return;
    const isTouch = e.pointerType === 'touch';
    if (isTouch) {
      const timer = window.setTimeout(() => {
        const p = pointerRef.current;
        if (!p || p.id !== athleteId || p.where !== where) return;
        p.longPressed = true;
        dragRef.current = { id: athleteId, x: e.clientX, y: e.clientY, moved: false };
        setDrag(dragRef.current);
        setPicked(athleteId);
        setTouchDragging(true);
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
        startAutoScroll(e.clientX, e.clientY);
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
      }, LONG_PRESS_MS);
      pointerRef.current = { id: athleteId, startX: e.clientX, startY: e.clientY, timer, longPressed: false, moved: false, pointerId: e.pointerId, touch: true, where };
    } else {
      pointerRef.current = { id: athleteId, startX: e.clientX, startY: e.clientY, timer: 0, longPressed: false, moved: false, pointerId: e.pointerId, touch: false, where };
      dragRef.current = { id: athleteId, x: e.clientX, y: e.clientY, moved: false };
      setDrag(dragRef.current);
      setPicked(athleteId);
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      startAutoScroll(e.clientX, e.clientY);
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
    }
  }

  function movePointer(e: React.PointerEvent) {
    const p = pointerRef.current;
    if (!p) return;
    if (p.longPressed) {
      const d = dragRef.current;
      if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
      d.moved = moved; d.x = e.clientX; d.y = e.clientY;
      setDrag({ ...d });
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      if (moved) e.preventDefault();
    } else if (p.touch) {
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 8) {
        p.moved = true;
        window.clearTimeout(p.timer);
      }
    } else {
      const d = dragRef.current;
      if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
      d.moved = moved; d.x = e.clientX; d.y = e.clientY;
      setDrag({ ...d });
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      if (moved) e.preventDefault();
    }
  }

  function endPointer(e: React.PointerEvent) {
    const p = pointerRef.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    if (p.longPressed || (!p.touch && p.moved)) {
      dropAt(e.clientX, e.clientY);
    } else if (!p.moved && p.where === 'bench') {
      setPicked(p.id);
    }
    dragRef.current = null;
    setDrag(null);
    setTouchDragging(false);
    pointerRef.current = null;
    stopAutoScroll();
  }

  function cancelPointer() {
    window.clearTimeout(pointerRef.current?.timer ?? 0);
    pointerRef.current = null;
    dragRef.current = null;
    setDrag(null);
    setTouchDragging(false);
    stopAutoScroll();
  }

  const onSlotClick = (idx: number) => {
    if (suppressClickRef.current) return;
    const occupant = assignments[idx];
    if (picked && !dragRef.current?.moved) { place(picked, idx); return; }
    if (occupant) { unassign(occupant); setPicked(occupant); }
  };

  const onBenchClick = (athleteId: string) => { if (suppressClickRef.current) return; setPicked(athleteId); };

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
                <div onPointerDown={id ? (e) => beginPointer(e, id, 'slot') : undefined} onPointerMove={movePointer} onPointerUp={endPointer} onPointerCancel={cancelPointer}
                  className={`relative h-12 w-12 sm:h-14 sm:w-14 rounded-full border-2 shadow overflow-visible ${id ? 'border-white cursor-grab active:cursor-grabbing' : isTarget ? 'border-primary bg-primary/25 ring-2 ring-primary/40' : 'border-white/90 bg-white/70'}`}
                  style={{ touchAction: touchDragging ? 'none' : id ? 'none' : 'auto', opacity: isDragging ? 0.35 : 1 }} title={id ? nameOf(id) : s.role}>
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
                    <div className="relative" onPointerDown={(e) => beginPointer(e, c.athleteId, 'bench')} onPointerMove={movePointer} onPointerUp={endPointer} onPointerCancel={cancelPointer} style={{ touchAction: 'none' }}>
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
  const callups = useMemo(() => (sheet.callups ?? []).filter((c: any) => c.athleteStatus !== 'inactive'), [sheet.callups]);
  const starters = useMemo(() => callups.filter((c: any) => c.isStarter), [callups]);
  const bench = useMemo(() => callups.filter((c: any) => !c.isStarter), [callups]);
  const onField = starters.length ? starters : callups;
  const clubName = sheet.club?.name ?? sheet.match?.homeName ?? 'Mi equipo';
  const home = sheet.match?.homeName ?? '';
  const away = sheet.match?.awayName ?? '';
  const rival = home && home !== clubName ? home : (away && away !== clubName ? away : (away || home || 'Rival'));
  const scheduledAt = sheet.match?.scheduledAt ? new Date(sheet.match.scheduledAt).getTime() : NaN;

  const [added1, setAdded1] = useState(5);
  const [added2, setAdded2] = useState(5);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const kickoffIn = Number.isFinite(scheduledAt) ? Math.max(0, Math.floor((scheduledAt - now) / 1000)) : null;
  const matchStarted = kickoffIn === 0 || sheet.match?.status === 'live';
  const [running, setRunning] = useState(false);
  const [sec, setSec] = useState(() => {
    if (sheet.match?.clockStartedAt) return Math.max(0, Math.floor((Date.now() - new Date(sheet.match.clockStartedAt).getTime()) / 1000));
    if (Number.isFinite(scheduledAt) && Date.now() >= scheduledAt) return Math.min(3 * 60 * 60, Math.floor((Date.now() - scheduledAt) / 1000));
    return 0;
  });
  const finished = Number.isFinite(scheduledAt) && (Date.now() - scheduledAt) / 1000 >= 3 * 60 * 60;
  useEffect(() => {
    if (matchStarted && !running && !finished) {
      if (Number.isFinite(scheduledAt) && Date.now() >= scheduledAt && !sheet.match?.clockStartedAt) {
        setSec(Math.min(3 * 60 * 60, Math.max(0, Math.floor((Date.now() - scheduledAt) / 1000))));
      }
      setRunning(true);
    }
  }, [matchStarted, running, scheduledAt, sheet.match?.clockStartedAt, finished]);
  useEffect(() => { if (finished && running) setRunning(false); }, [finished, running]);
  useEffect(() => { if (!running) return; const t = setInterval(() => setSec((s) => s + 1), 1000); return () => clearInterval(t); }, [running]);
  const minute = Math.floor(sec / 60);

  const fmtCountdown = (total: number) => {
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${String(d).padStart(2, '0')}:${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const fmtClock = (total: number) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

  const ev = sheet.discipline?.eventTypes ?? [];
  const evType = (code: string) => ev.find((x: any) => x.code === code);
  const add = useMutation({
    mutationFn: (e: any) => historyApi.addEvent(clubId, matchId, { id: crypto.randomUUID(), eventTypeId: e.eventTypeId, period: e.period ?? '1H', minute: e.minute ?? minute, teamSide: e.teamSide ?? 'own', athleteId: e.athleteId, relatedAthleteId: e.relatedAthleteId, notes: e.notes }),
    onSuccess: onSaved,
  });

  type ModalKind = null | 'goal' | 'own' | 'sub' | 'yellow' | 'red';
  const [modal, setModal] = useState<ModalKind>(null);
  const [scorer, setScorer] = useState('');
  const [assist, setAssist] = useState('');
  const [play, setPlay] = useState('contragolpe');
  const [player, setPlayer] = useState('');
  const [ins, setIns] = useState<string[]>([]);
  const [outs, setOuts] = useState<string[]>([]);

  const openGoal = () => { setScorer(''); setAssist(''); setPlay('contragolpe'); setModal('goal'); };
  const openOwn = () => { setPlay('balon parado'); setModal('own'); };
  const openSub = () => { setIns([]); setOuts([]); setModal('sub'); };
  const openCard = (k: 'yellow' | 'red') => { setPlayer(''); setModal(k); };
  const pickGoalPlayer = (id: string) => {
    if (scorer === id) { setScorer(''); return; }
    if (assist === id) { setAssist(''); return; }
    if (!scorer) { setScorer(id); return; }
    if (!assist) { setAssist(id); return; }
    setScorer(id); setAssist('');
  };

  const submit = () => {
    if (modal === 'goal') {
      if (!scorer) return;
      add.mutate({ eventTypeId: evType('goal')?.id, athleteId: scorer, relatedAthleteId: assist || undefined, notes: play, teamSide: 'own' });
    } else if (modal === 'own') {
      add.mutate({ eventTypeId: evType('own_goal')?.id, notes: play, teamSide: 'opponent' });
    } else if (modal === 'sub') {
      if (ins.length === 0 || ins.length !== outs.length) return;
      ins.forEach((inId, i) => {
        add.mutate({ eventTypeId: evType('substitution')?.id, athleteId: inId, relatedAthleteId: outs[i], teamSide: 'own', notes: `cambio ${i + 1}/${ins.length}` });
      });
    } else if (modal === 'yellow' || modal === 'red') {
      if (!player) return;
      add.mutate({ eventTypeId: evType(modal === 'yellow' ? 'yellow_card' : 'red_card')?.id, athleteId: player, teamSide: 'own' });
    }
    setModal(null);
  };

  const PlayerPick = ({ value, onChange, list, label, marker }: { value: string; onChange: (v: string) => void; list: any[]; label: string; marker?: any }) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto">
        {list.map((c: any) => {
          const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.athleteId.slice(0, 6);
          const sel = value === c.athleteId;
          return (
            <button type="button" key={c.athleteId} onClick={() => onChange(sel ? '' : c.athleteId)} className={`flex flex-col items-center gap-1 rounded-sm border p-2 ${sel ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border'}`}>
              <div className="relative">
                <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700">
                  {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" /> : <span>{`${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() || '?'}</span>}
                </div>
                <span className="absolute -top-1 -left-1 min-w-[18px] rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-4 text-slate-900 shadow">{c.jerseyNumber ?? '-'}</span>
                {sel && marker}
              </div>
              <span className="w-full truncate text-[10px] leading-tight">{name}</span>
            </button>
          );
        })}
        {list.length === 0 && <div className="col-span-full text-xs text-muted py-2 text-center">Sin jugadores disponibles.</div>}
      </div>
    </div>
  );

  const PlayerPickMulti = ({ values, onChange, list, label, max, marker }: { values: string[]; onChange: (v: string[]) => void; list: any[]; label: string; max?: number; marker?: any }) => (
    <div className="space-y-1">
      <Label>{label}{max ? ` (máx ${max})` : ''}</Label>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto">
        {list.map((c: any) => {
          const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.athleteId.slice(0, 6);
          const sel = values.includes(c.athleteId);
          const disabled = !sel && max != null && values.length >= max;
          return (
            <button type="button" key={c.athleteId} disabled={disabled} onClick={() => onChange(sel ? values.filter((x) => x !== c.athleteId) : [...values, c.athleteId])} className={`flex flex-col items-center gap-1 rounded-sm border p-2 ${sel ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border'} ${disabled ? 'opacity-40' : ''}`}>
              <div className="relative">
                <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700">
                  {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" /> : <span>{`${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() || '?'}</span>}
                </div>
                <span className="absolute -top-1 -left-1 min-w-[18px] rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-4 text-slate-900 shadow">{c.jerseyNumber ?? '-'}</span>
                {sel && marker}
              </div>
              <span className="w-full truncate text-[10px] leading-tight">{name}</span>
            </button>
          );
        })}
        {list.length === 0 && <div className="col-span-full text-xs text-muted py-2 text-center">Sin jugadores disponibles.</div>}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="rounded-sm border border-border bg-slate-50 p-3 text-center">
        <div className="text-xs text-muted">Inicio de partido</div>
        <div className="font-semibold">{clubName} vs {rival}</div>
        {kickoffIn != null && kickoffIn > 0 && (
          <div className="mt-1 text-lg font-mono text-primary">Comienza en {fmtCountdown(kickoffIn)}</div>
        )}
        {kickoffIn === 0 && !finished && <div className="mt-1 text-xs text-success">Partido en curso</div>}
        {finished && <div className="mt-1 text-xs text-muted">Partido finalizado (cronómetro inactivo)</div>}
        {!Number.isFinite(scheduledAt) && <div className="mt-1 text-xs text-muted">Sin hora programada</div>}
      </div>

      <div className="flex items-center justify-center">
        <svg width="160" height="160" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#E2E8F0" strokeWidth="2" />
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#059669" strokeWidth="2" strokeDasharray={`${Math.min(100, ((sec % 3600) / 3600) * 100)} 100`} transform="rotate(-90 18 18)" />
          <text x="18" y="20" textAnchor="middle" className="fill-slate-900" fontSize="5">{fmtClock(sec)}</text>
        </svg>
      </div>
      <div className="flex justify-center gap-2">
        <Button size="sm" disabled={finished} onClick={() => { if (finished) return; setRunning(true); historyApi.startClock(clubId, matchId, 'start').catch(() => {}); competitionsApi.setMatchdayStatus(clubId, sheet.match?.competitionId, sheet.match?.matchday ?? 0, 'in_progress').catch(() => {}); }}>Iniciar</Button>
        <Button size="sm" variant="outline" onClick={() => { setRunning(false); historyApi.startClock(clubId, matchId, 'pause').catch(() => {}); }}>Pausar</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="flex items-center gap-2">Agregado 1T (min)<Input type="number" min={0} value={added1} onChange={(e) => setAdded1(Number(e.target.value || 0))} className="h-8 w-20" /></label>
        <label className="flex items-center gap-2">Agregado 2T (min)<Input type="number" min={0} value={added2} onChange={(e) => setAdded2(Number(e.target.value || 0))} className="h-8 w-20" /></label>
      </div>
      <div className="text-[11px] text-muted text-center">Fútbol: 45+{added1} · descanso 15 · 45+{added2} (≈ {110 + added1 + added2} min)</div>

      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" onClick={openGoal}>Gol a favor</Button>
        <Button size="sm" variant="outline" onClick={openOwn}>Gol en contra</Button>
        <Button size="sm" variant="outline" onClick={openSub}>Sustitución</Button>
        <Button size="sm" variant="outline" onClick={() => openCard('yellow')}>Amarilla</Button>
        <Button size="sm" variant="outline" onClick={() => openCard('red')}>Roja</Button>
      </div>
      <div className="text-xs text-muted">Minuto actual: {minute}' · eventos: {sheet.events?.length ?? 0} · en cancha: {onField.length}</div>

      {modal && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center p-3" onClick={() => setModal(null)}>
          <div className="w-full max-w-lg rounded-lg bg-white p-4 space-y-3 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="font-semibold">
              {modal === 'goal' && 'Gol a favor'}
              {modal === 'own' && 'Gol en contra'}
              {modal === 'sub' && 'Sustitución'}
              {modal === 'yellow' && 'Tarjeta amarilla'}
              {modal === 'red' && 'Tarjeta roja'}
              <span className="ml-2 text-xs text-muted font-normal">Min {minute}'</span>
            </div>

            {modal === 'goal' && <>
              <div className="space-y-1">
                <Label>Goleador y asistencia</Label>
                <div className="text-[11px] text-muted">1er toque: goleador. 2do toque: asistidor. Toca de nuevo para quitar.</div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto">
                  {onField.map((c: any) => {
                    const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.athleteId.slice(0, 6);
                    const isScorer = scorer === c.athleteId;
                    const isAssist = assist === c.athleteId;
                    const clubColor = sheet.club?.primaryColor || sheet.club?.secondaryColor || '#0f172a';
                    return (
                      <button type="button" key={c.athleteId} onClick={() => pickGoalPlayer(c.athleteId)} className={`flex flex-col items-center gap-1 rounded-sm border p-2 ${(isScorer || isAssist) ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border'}`}>
                        <div className="relative">
                          <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700">
                            {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" /> : <span>{`${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() || '?'}</span>}
                          </div>
                          <span className="absolute -top-1 -left-1 min-w-[18px] rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-4 text-slate-900 shadow">{c.jerseyNumber ?? '-'}</span>
                          {isScorer && <span className="absolute -top-1 -right-1" style={{ color: clubColor }} title="Goleador"><svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7l2 2.5 3 .5-2 2.5.5 3L12 14l-3.5 1.5.5-3L7 10l3-.5z"/><path d="M12 3v4M7 10l-3.5 1M9 15.5 7 19M15 15.5 17 19M17 10l3.5 1"/></svg></span>}
                          {isAssist && <span className="absolute -top-1 -right-1" style={{ color: clubColor }} title="Asistencia"><svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 14h10l2-2 4 1 2 2v2H3z"/><path d="M13 12l-2-4-2-1-2 2"/><path d="M7 14v3M12 14v3M17 15v2"/></svg></span>}
                        </div>
                        <span className="w-full truncate text-[10px] leading-tight">{name}</span>
                        {(isScorer || isAssist) && <span className="text-[9px] font-semibold" style={{ color: clubColor }}>{isScorer ? 'Gol' : 'Asistencia'}</span>}
                      </button>
                    );
                  })}
                  {onField.length === 0 && <div className="col-span-full text-xs text-muted py-2 text-center">Sin jugadores disponibles.</div>}
                </div>
              </div>
              <div className="space-y-1"><Label>Jugada</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={play} onChange={(e) => setPlay(e.target.value)}>
                  {['contragolpe', 'presion', 'balon parado', 'penal', 'situacion creada'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            </>}

            {modal === 'own' && <>
              <div className="space-y-1"><Label>Jugada</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={play} onChange={(e) => setPlay(e.target.value)}>
                  {['balon parado', 'contra golpe', 'error en salida', 'presion', 'situacion creada', 'penal'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div className="text-xs text-muted">No se registra goleador/asistente rival.</div>
            </>}

            {modal === 'sub' && <>
              <PlayerPickMulti label="Entran (banquillo)" values={ins} onChange={setIns} list={bench} max={3} marker={<span className="absolute -top-1 -right-1 text-green-600" title="Entra"><ArrowUp className="h-4 w-4" /></span>} />
              <PlayerPickMulti label="Salen (en cancha)" values={outs} onChange={setOuts} list={onField} max={Math.max(1, ins.length || 3)} marker={<span className="absolute -top-1 -right-1 text-red-600" title="Sale"><ArrowDown className="h-4 w-4" /></span>} />
              {ins.length !== outs.length && <div className="text-xs text-danger">Debe salir la misma cantidad que entra ({ins.length}).</div>}
            </>}

            {(modal === 'yellow' || modal === 'red') && <>
              <PlayerPick label="Jugador" value={player} onChange={setPlayer} list={onField} marker={<span className="absolute -top-1 -right-1" title={modal === 'yellow' ? 'Amarilla' : 'Roja'}><RectangleVertical className="h-4 w-4" style={{ color: modal === 'yellow' ? '#EAB308' : '#DC2626', fill: modal === 'yellow' ? '#FACC15' : '#EF4444' }} /></span>} />
            </>}

            <div className="flex gap-2 justify-end">
              <Button size="sm" variant="outline" onClick={() => setModal(null)}>Cancelar</Button>
              <Button size="sm" onClick={submit} disabled={add.isPending || (modal === 'goal' && !scorer) || ((modal === 'yellow' || modal === 'red') && !player) || (modal === 'sub' && (ins.length === 0 || ins.length !== outs.length))}>Guardar</Button>
            </div>
          </div>
        </div>
      )}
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
