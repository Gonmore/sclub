import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { competitionsApi } from '@/api/endpoints/competitions';
import { useCtxStore } from '@/stores/context.store';

export function CompetitionsPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const [seasonName, setSeasonName] = useState('2026');
  const [compName, setCompName] = useState('');
  const [format, setFormat] = useState('league');
  const [opponent, setOpponent] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const seasonsQ = useQuery({ queryKey: ['seasons', clubId], queryFn: () => competitionsApi.seasons(clubId!), enabled: !!clubId });
  const compsQ = useQuery({ queryKey: ['competitions', clubId, divisionId], queryFn: () => competitionsApi.list(clubId!, { divisionId: divisionId ?? undefined }), enabled: !!clubId });
  const createSeason = useMutation({ mutationFn: (body: any) => competitionsApi.createSeason(clubId!, body), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons', clubId] }) });
  const createOpp = useMutation({ mutationFn: (body: any) => competitionsApi.createOpponent(clubId!, body) });
  const createComp = useMutation({
    mutationFn: async () => {
      let opponentIds: string[] = [];
      if (opponent) { const o: any = await createOpp.mutateAsync({ name: opponent }); opponentIds = [o.id]; }
      return competitionsApi.create(clubId!, { seasonId, divisionId, name: compName, format, legs: 1, opponentIds, knockoutTeams: format === 'knockout' ? 2 : undefined });
    },
    onSuccess: () => { setCompName(''); setOpponent(''); qc.invalidateQueries({ queryKey: ['competitions', clubId, divisionId] }); },
  });

  const seasonId = seasonsQ.data?.[0]?.id;
  const comp = compsQ.data?.find((c) => c.id === selected) ?? compsQ.data?.[0];
  const matchesQ = useQuery({ queryKey: ['matches', clubId, comp?.id], queryFn: () => competitionsApi.matches(clubId!, comp!.id), enabled: !!comp });
  const standingsQ = useQuery({ queryKey: ['standings', clubId, comp?.id], queryFn: () => competitionsApi.standings(clubId!, comp!.id), enabled: !!comp });
  const bracketQ = useQuery({ queryKey: ['bracket', clubId, comp?.id], queryFn: () => apiFetchBracket(clubId!, comp!.id), enabled: !!comp && (comp.format.includes('knockout') || comp.format === 'knockout') });

  const grouped = useMemo(() => {
    const g = new Map<number, any[]>();
    for (const m of matchesQ.data ?? []) { const k = m.matchday ?? 0; if (!g.has(k)) g.set(k, []); g.get(k)!.push(m); }
    return [...g.entries()].sort((a, b) => a[0] - b[0]);
  }, [matchesQ.data]);

  return (
    <div>
      <PageHeader title="Competencias" description="Temporadas, competencias, fixture, tabla y llaves" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-3">
            <Card><CardContent className="p-4">
              <h3 className="font-semibold mb-2">Temporadas</h3>
              <div className="flex flex-wrap gap-2">
                {seasonsQ.data?.map((s) => <Badge key={s.id}>{s.name} · {s.status}</Badge>)}
                {seasonsQ.data?.length === 0 && <div className="text-sm text-muted">Sin temporadas</div>}
              </div>
            </CardContent></Card>
            {compsQ.data?.map((c) => (
              <Card key={c.id} className={comp?.id === c.id ? 'ring-2 ring-primary cursor-pointer' : 'cursor-pointer'} onClick={() => setSelected(c.id)}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div><div className="font-semibold">{c.name}</div><div className="text-sm text-muted">{c.format} · {c.status}</div></div>
                  <Badge>{c.format}</Badge>
                </CardContent>
              </Card>
            ))}
            {compsQ.data?.length === 0 && <EmptyState title="Sin competencias" description="Crea una competencia." />}
            {comp && (
              <>
                <Card><CardContent className="p-4 space-y-2">
                  <h3 className="font-semibold">{comp.name} · Fixture por fecha</h3>
                  {grouped.map(([day, ms]) => (
                    <div key={day} className="space-y-1">
                      <div className="text-xs text-muted">Fecha {day}</div>
                      {ms.map((m) => <ResultRow key={m.id} clubId={clubId!} match={m} onSaved={() => { matchesQ.refetch(); standingsQ.refetch(); }} />)}
                    </div>
                  ))}
                  {grouped.length === 0 && <div className="text-sm text-muted">Sin fixture.</div>}
                </CardContent></Card>
                <Card><CardContent className="p-4">
                  <h3 className="font-semibold mb-2">Tabla</h3>
                  {standingsQ.data?.map((r: any, i: number) => <div key={r.teamId} className="text-sm flex justify-between"><span>{i + 1}. {r.teamId.slice(0, 6)}</span><span>PJ {r.played} · DG {r.gd} · Pts {r.points}</span></div>)}
                  {standingsQ.data?.length === 0 && <div className="text-sm text-muted">Sin tabla (amistoso).</div>}
                </CardContent></Card>
                {bracketQ.data && bracketQ.data.length > 0 && (
                  <Card><CardContent className="p-4">
                    <h3 className="font-semibold mb-2">Llaves</h3>
                    {bracketQ.data.map((r: any) => <div key={r.round} className="text-sm"><b>{r.round}</b> · ganan: {r.winners.map((w: string) => w.slice(0, 6)).join(', ') || '-'}</div>)}
                  </CardContent></Card>
                )}
              </>
            )}
          </div>

          <div className="space-y-4">
            <Card><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">Nueva temporada</h3>
              <div className="space-y-1"><Label>Nombre</Label><Input value={seasonName} onChange={(e) => setSeasonName(e.target.value)} /></div>
              <Button className="w-full" disabled={createSeason.isPending || !seasonName}
                onClick={() => createSeason.mutate({ name: seasonName, startsOn: `${seasonName}-01-01`, endsOn: `${seasonName}-12-31` })}>
                {createSeason.isPending ? 'Creando...' : 'Crear temporada'}
              </Button>
            </CardContent></Card>
            <Card><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">Nueva competencia</h3>
              <div className="space-y-1"><Label>Nombre</Label><Input value={compName} onChange={(e) => setCompName(e.target.value)} /></div>
              <div className="space-y-1"><Label>Formato</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="league">Liga</option><option value="knockout">Copa</option><option value="league_knockout">Liga + Copa</option><option value="friendly">Amistoso</option>
                </select>
              </div>
              {format !== 'friendly' && <div className="space-y-1"><Label>Rival</Label><Input value={opponent} onChange={(e) => setOpponent(e.target.value)} /></div>}
              {createComp.error && <div className="text-sm text-danger">{(createComp.error as any)?.data?.error?.message ?? 'Error'}</div>}
              <Button className="w-full" disabled={createComp.isPending || !compName || !seasonId || !divisionId}
                onClick={() => createComp.mutate()}>
                {createComp.isPending ? 'Creando...' : 'Crear'}
              </Button>
            </CardContent></Card>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultRow({ clubId, match, onSaved }: { clubId: string; match: any; onSaved: () => void }) {
  const [h, setH] = useState(match.homeScore ?? 0);
  const [a, setA] = useState(match.awayScore ?? 0);
  const [hp, setHp] = useState(match.homePenalties ?? '');
  const [ap, setAp] = useState(match.awayPenalties ?? '');
  const save = useMutation({
    mutationFn: () => competitionsApi.result(clubId, match.id, { homeScore: h, awayScore: a, homePenalties: hp !== '' ? Number(hp) : undefined, awayPenalties: ap !== '' ? Number(ap) : undefined }),
    onSuccess: onSaved,
  });
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-16">{match.status}</span>
      <Input className="h-8 w-14" type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
      <span>:</span>
      <Input className="h-8 w-14" type="number" value={a} onChange={(e) => setA(Number(e.target.value))} />
      <Input className="h-8 w-14" type="number" placeholder="pen H" value={hp} onChange={(e) => setHp(e.target.value)} />
      <Input className="h-8 w-14" type="number" placeholder="pen A" value={ap} onChange={(e) => setAp(e.target.value)} />
      <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Guardar</Button>
      {save.error && <span className="text-danger text-xs">{(save.error as any)?.data?.error?.message}</span>}
    </div>
  );
}

async function apiFetchBracket(clubId: string, compId: string) {
  const { apiFetch } = await import('@/api/client');
  return apiFetch<any[]>(`/api/v1/clubs/${clubId}/competitions/${compId}/bracket`);
}