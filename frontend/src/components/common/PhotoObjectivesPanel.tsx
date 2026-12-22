import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Plus, Trash2, Pencil } from 'lucide-react';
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

export function PhotoObjectivesPanel({ clubId, clubSlug, title }: { clubId: string; clubSlug?: string; title?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PhotoObjective | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [scope, setScope] = useState<'club' | 'division' | 'athlete'>('club');
  const [kind, setKind] = useState<'image' | 'document'>('image');
  const [targetCount, setTargetCount] = useState('1');
  const [selectedDivs, setSelectedDivs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({ queryKey: ['photo-obj', clubId], queryFn: () => photoObjectivesApi.list(clubId) });
  const divsQ = useQuery({ queryKey: ['divs', clubId], queryFn: () => clubsApi.divisions(clubId) });

  const slug = (clubSlug || clubId.slice(0, 6)).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const suffix = scope === 'club' ? '' : (scope === 'division' ? '_DIV' : '_ATH');
  const existingCount = (q.data?.length ?? 0) + 1;
  const autoCode = 'OBJ_' + slug + suffix + '_' + String(existingCount).padStart(3, '0');

  const save = useMutation({
    mutationFn: async () => {
      const body: any = { scope, kind, code: (code.trim() || autoCode), name: name.trim(), targetCount: Number(targetCount) || 1 };
      if (scope === 'club') {
        body.divisionIds = [];
      } else {
        body.divisionIds = selectedDivs;
      }
      if (editing) return photoObjectivesApi.update(clubId, editing.id, body);
      return photoObjectivesApi.create(clubId, body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['photo-obj', clubId] }); setOpen(false); setEditing(null); setName(''); setCode(''); setTargetCount('1'); setSelectedDivs([]); setError(null); },
    onError: (e: any) => setError(e?.message || 'Error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => photoObjectivesApi.remove(clubId, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photo-obj', clubId] }),
  });

  function openCreate() { setEditing(null); setName(''); setCode(''); setScope('club'); setKind('image'); setTargetCount('1'); setSelectedDivs([]); setError(null); setOpen(true); }
  function openEdit(o: PhotoObjective) { setEditing(o); setName(o.name); setCode(o.code); setScope(o.scope); setKind(o.kind); setTargetCount(String(o.targetCount)); setSelectedDivs(o.divisionId ? [o.divisionId] : []); setError(null); setOpen(true); }
  function toggleDiv(id: string) { setSelectedDivs((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]); }

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{title || 'Objetivos de imágenes/documentación'}</h3>
          <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Nuevo objetivo</Button>
        </div>
        {q.isLoading && <div className="text-muted text-sm">Cargando...</div>}
        {q.data?.length === 0 && <div className="text-sm text-muted">Sin objetivos definidos.</div>}
        <div className="space-y-3">
          {q.data?.map((o) => (
            <div key={o.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium truncate">{o.name} <Badge className="ml-1 text-[10px]">{o.kind === 'image' ? 'Imagen' : 'Documento'}</Badge> <Badge className="ml-1 text-[10px]">{o.scope}</Badge></div>
                  <div className="text-xs text-muted">{o.code} · {o.scope === 'athlete' && o.totalAthletes != null ? (o.completedAthletes + '/' + o.totalAthletes + ' jugadores') : ((o.current ?? 0) + '/' + (o.target ?? o.targetCount))}</div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button className="text-primary" onClick={() => openEdit(o)}><Pencil className="h-4 w-4" /></button>
                  <button className="text-danger" onClick={() => remove.mutate(o.id)}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <ProgressBar current={o.scope === 'athlete' ? (o.completedAthletes ?? 0) : (o.current ?? 0)} target={o.scope === 'athlete' ? (o.totalAthletes ?? 1) : (o.target ?? o.targetCount)} />
            </div>
          ))}
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader title={editing ? 'Editar objetivo' : 'Nuevo objetivo'} />
          <div className="space-y-3">
            {error && <div className="text-sm text-danger">{error}</div>}
            <div className="space-y-1"><Label>Nombre *</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Foto carnet, CI anverso, etc." /></div>
            <div className="space-y-1"><Label>Código (auto si vacío)</Label><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={autoCode} /></div>
            <div className="text-xs text-muted">Se generará: {autoCode}</div>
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
            <div className="space-y-1"><Label>Cantidad objetivo</Label><Input type="number" value={targetCount} onChange={(e) => setTargetCount(e.target.value)} /></div>
            <Button className="w-full" disabled={save.isPending || !name.trim() || (scope !== 'club' && selectedDivs.length === 0)} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : 'Guardar'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
