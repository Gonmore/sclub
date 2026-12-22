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
import { useCtxStore } from '@/stores/context.store';

function ProgressBar({ current, target }: { current: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <div className="h-2 w-full rounded bg-muted overflow-hidden">
      <div className="h-full bg-primary" style={{ width: pct + '%' }} />
    </div>
  );
}

export function PhotoObjectivesPanel({ clubId, divisionId, title }: { clubId: string; divisionId?: string; title?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PhotoObjective | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [scope, setScope] = useState<'club' | 'division' | 'athlete'>('club');
  const [kind, setKind] = useState<'image' | 'document'>('image');
  const [targetCount, setTargetCount] = useState('1');
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({ queryKey: ['photo-obj', clubId, divisionId], queryFn: () => photoObjectivesApi.list(clubId, { divisionId }) });

  const save = useMutation({
    mutationFn: async () => {
      const body = { divisionId: divisionId || null, scope, kind, code: code.trim() || name.trim().toLowerCase().replace(/\s+/g, '_'), name: name.trim(), targetCount: Number(targetCount) || 1 };
      if (editing) return photoObjectivesApi.update(clubId, editing.id, body);
      return photoObjectivesApi.create(clubId, body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['photo-obj', clubId, divisionId] }); setOpen(false); setEditing(null); setName(''); setCode(''); setTargetCount('1'); setError(null); },
    onError: (e: any) => setError(e?.message || 'Error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => photoObjectivesApi.remove(clubId, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photo-obj', clubId, divisionId] }),
  });

  function openCreate() { setEditing(null); setName(''); setCode(''); setScope(divisionId ? 'division' : 'club'); setKind('image'); setTargetCount('1'); setError(null); setOpen(true); }
  function openEdit(o: PhotoObjective) { setEditing(o); setName(o.name); setCode(o.code); setScope(o.scope); setKind(o.kind); setTargetCount(String(o.targetCount)); setError(null); setOpen(true); }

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
                  {o.scope === 'athlete' && o.totalAthletes != null ? (
                    <div className="text-xs text-muted">{o.completedAthletes}/{o.totalAthletes} jugadores completos</div>
                  ) : (
                    <div className="text-xs text-muted">{o.current ?? 0}/{o.target ?? o.targetCount}</div>
                  )}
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
            <div className="space-y-1"><Label>Código</Label><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="auto" /></div>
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
            <div className="space-y-1"><Label>Cantidad objetivo</Label><Input type="number" value={targetCount} onChange={(e) => setTargetCount(e.target.value)} /></div>
            <Button className="w-full" disabled={save.isPending || !name.trim()} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : 'Guardar'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
