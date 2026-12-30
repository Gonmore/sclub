import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Plus, Trash2, Pencil, ChevronLeft, ChevronRight } from 'lucide-react';
import { photoObjectivesApi, type PhotoObjective } from '@/api/endpoints/photoObjectives';
import { clubsApi } from '@/api/endpoints/clubs';

function ProgressBar({ current, target }: { current: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <div className="h-2 w-full rounded bg-muted overflow-hidden">
      <div className="h-full bg-primary" style={{ width: pct + '%' }} />
    </div>
  );
}

function CircleProgress({ current, total, size = 56 }: { current: number; total: number; size?: number }) {
  const pct = total > 0 ? Math.min(100, (current / total) * 100) : 0;
  const r = size === 56 ? 22 : 12;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return (
    <svg width={size} height={size} viewBox={"0 0 " + size + " " + size}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={size===56?6:4} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#059669" strokeWidth={size===56?6:4}
        strokeDasharray={dash + ' ' + c} strokeLinecap="round" transform={"rotate(-90 " + (size/2) + " " + (size/2) + ")"} />
      <text x={size/2} y={size/2+4} textAnchor="middle" fontSize={size===56?11:8} fontWeight="700" fill="#0f172a">{Math.round(pct)}%</text>
    </svg>
  );
}

export function PhotoObjectivesPanel({ clubId, clubSlug, title }: { clubId: string; clubSlug?: string; title?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PhotoObjective | null>(null);
  const [scope, setScope] = useState<'club' | 'division' | 'athlete'>('club');
  const [kind, setKind] = useState<'image' | 'document'>('image');
  const [qty, setQty] = useState(1);
  const [names, setNames] = useState<string[]>(['']);
  const [selectedDivs, setSelectedDivs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const q = useQuery({ queryKey: ['photo-obj', clubId], queryFn: () => photoObjectivesApi.list(clubId) });
  const divsQ = useQuery({ queryKey: ['divs', clubId], queryFn: () => clubsApi.divisions(clubId) });
  const divName = (id: string | null) => (id ? (divsQ.data ?? []).find((d: any) => d.id === id)?.name ?? 'División' : 'Club');
  const filesByObj = useQuery({ queryKey: ['obj-files-all', clubId, (q.data ?? []).map((o: any) => o.id).join(',')], queryFn: async () => { const res: any = {}; for (const o of (q.data ?? [])) { try { res[o.id] = await photoObjectivesApi.files(clubId, o.id); } catch { res[o.id] = []; } } return res; } });

  const slug = (clubSlug || clubId.slice(0, 6)).toUpperCase().replace(/[^A-Z0-9]/g, '');

  const save = useMutation({
    mutationFn: async () => {
      const divList = scope === 'club' ? [null] : selectedDivs;
      for (const did of divList) {
        for (const n of names) {
          const nm = n.trim();
          if (!nm) continue;
          const body: any = { scope, kind, name: nm, targetCount: 1, divisionId: did, divisionIds: scope === 'club' ? [] : [did] };
          if (editing) await photoObjectivesApi.update(clubId, editing.id, body);
          else await photoObjectivesApi.create(clubId, body);
        }
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['photo-obj', clubId] }); setOpen(false); setEditing(null); setQty(1); setNames(['']); setSelectedDivs([]); setError(null); },
    onError: (e: any) => setError(e?.message || 'Error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => photoObjectivesApi.remove(clubId, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photo-obj', clubId] }),
  });

  function openCreate() { setEditing(null); setScope('club'); setKind('image'); setQty(1); setNames(['']); setSelectedDivs([]); setError(null); setOpen(true); }
  function openEdit(o: PhotoObjective) { setEditing(o); setScope(o.scope); setKind(o.kind); setQty(1); setNames([o.name]); setSelectedDivs(o.divisionId ? [o.divisionId] : []); setError(null); setOpen(true); }
  function toggleDiv(id: string) { setSelectedDivs((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]); }
  function changeQty(n: number) {
    const v = Math.max(1, n);
    setQty(v);
    setNames((prev) => {
      const next = [...prev];
      while (next.length < v) next.push('');
      while (next.length > v) next.pop();
      return next;
    });
  }
  const placeholder = kind === 'image' ? 'foto carnet' : 'certificado de nacimiento';

  function groupKey(o: PhotoObjective) { return o.scope + '|' + (o.divisionId || 'club'); }
  function renderGroup(kindFilter: 'image' | 'document') {
    const items = (q.data ?? []).filter((o: PhotoObjective) => o.kind === kindFilter);
    if (items.length === 0) return <div className="text-sm text-muted">Sin objetivos.</div>;
    const groups = new Map<string, PhotoObjective[]>();
    for (const o of items) {
      const k = groupKey(o);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(o);
    }
    return (
      <div className="space-y-3">
        {[...groups.entries()].map(([gk, objs]) => {
          const first = objs[0];
          const isAthlete = first.scope === 'athlete';
          const expandedKey = gk + kindFilter;
          const isExp = !!expanded[expandedKey];
          const aggCurrent = objs.reduce((a, o) => a + (o.current ?? 0), 0);
          const aggTarget = objs.reduce((a, o) => a + (o.target ?? o.targetCount), 0);
          const totalAthletes = objs[0]?.totalAthletes ?? 0;
          let completedAthletes = 0;
          if (isAthlete) {
            const perObjAthletes = objs.map((o: any) => new Set((filesByObj.data?.[o.id] ?? []).map((f: any) => f.athleteId).filter(Boolean)));
            if (perObjAthletes.length > 0) {
              const first = perObjAthletes[0];
              completedAthletes = [...first].filter((a) => perObjAthletes.every((s) => s.has(a))).length;
            }
          } else {
            completedAthletes = objs[0]?.completedAthletes ?? 0;
          }
          return (
            <div key={gk} className="border border-border rounded p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge className="bg-slate-200 text-slate-700">{first.scope === 'club' ? 'Club' : first.scope === 'division' ? 'División' : 'Jugador'}</Badge>
                  <Badge className="bg-primary/10 text-primary">{divName(first.divisionId)}</Badge>
                  <span className="text-xs text-muted">{objs.length} objetivo(s)</span>
                </div>
                <button className="text-primary text-xs" onClick={() => setExpanded((p) => ({ ...p, [expandedKey]: !isExp }))}>
                  {isExp ? 'Ocultar' : 'Expandir'}
                </button>
              </div>
              {isAthlete ? (
                <div className="flex items-center gap-3">
                  <CircleProgress current={completedAthletes} total={totalAthletes || 1} />
                  <div className="text-sm">
                    <div className="font-medium">{completedAthletes}/{totalAthletes} jugadores</div>
                    <div className="text-xs text-muted">completos</div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-xs text-muted">{aggCurrent}/{aggTarget}</div>
                  <ProgressBar current={aggCurrent} target={aggTarget || 1} />
                </div>
              )}
              {isExp && (
                <div className="space-y-2 pt-2">
                  {objs.map((o) => {
                    const up = filesByObj.data?.[o.id]?.length ?? 0;
                    const tot = isAthlete ? (totalAthletes || 1) : (o.target ?? o.targetCount ?? 1);
                    return (
                    <div key={o.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <CircleProgress current={up} total={tot} size={32} />
                        <div className="min-w-0">
                          <div className="truncate">{o.name}</div>
                          <div className="text-xs text-muted">{o.code} · {up}/{tot} {up >= tot ? '✓' : ''}</div>
                        </div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button className="text-primary" onClick={() => openEdit(o)}><Pencil className="h-4 w-4" /></button>
                        <button className="text-danger" onClick={() => remove.mutate(o.id)}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{title || 'Objetivos de imágenes/documentación'}</h3>
          <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Nuevo objetivo</Button>
        </div>
        {q.isLoading && <div className="text-muted text-sm">Cargando...</div>}
        {q.data?.length === 0 && <div className="text-sm text-muted">Sin objetivos definidos.</div>}
        <div>
          <h4 className="font-medium text-sm mb-2">Imágenes</h4>
          {renderGroup('image')}
        </div>
        <div>
          <h4 className="font-medium text-sm mb-2">Documentación</h4>
          {renderGroup('document')}
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader title={editing ? 'Editar objetivo' : 'Nuevo objetivo'} />
          <div className="space-y-3">
            {error && <div className="text-sm text-danger">{error}</div>}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Alcance</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={scope} onChange={(e) => setScope(e.target.value as any)}>
                  <option value="club">Club</option>
                  <option value="division">División</option>
                  <option value="athlete">Jugador</option>
                </select>
              </div>
              <div className="space-y-1"><Label>Tipo</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={kind} onChange={(e) => setKind(e.target.value as any)}>
                  <option value="image">Imagen</option>
                  <option value="document">Documento</option>
                </select>
              </div>
            </div>
            {scope !== 'club' && (
              <div className="space-y-1">
                <Label>Divisiones *</Label>
                <div className="max-h-40 overflow-y-auto space-y-1 border border-border rounded p-2">
                  {(divsQ.data ?? []).map((d: any) => (
                    <label key={d.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={selectedDivs.includes(d.id)} onChange={() => toggleDiv(d.id)} />
                      {d.name}
                    </label>
                  ))}
                </div>
                {selectedDivs.length === 0 && <div className="text-xs text-danger">Selecciona al menos una división</div>}
              </div>
            )}
            <div className="space-y-1">
              <Label>Cantidad</Label>
              <div className="flex items-center gap-3">
                <button type="button" className="h-12 w-12 rounded border border-border text-2xl font-bold" onClick={() => changeQty(qty - 1)}>‹</button>
                <div className="text-3xl font-bold w-12 text-center">{qty}</div>
                <button type="button" className="h-12 w-12 rounded border border-border text-2xl font-bold" onClick={() => changeQty(qty + 1)}>›</button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Nombres</Label>
              {names.map((n, i) => (
                <Input key={i} value={n} onChange={(e) => setNames((prev) => prev.map((x, j) => j === i ? e.target.value : x))} placeholder={placeholder} />
              ))}
            </div>
            <Button className="w-full" disabled={save.isPending || names.every((n) => !n.trim()) || (scope !== 'club' && selectedDivs.length === 0)} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : 'Guardar'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
