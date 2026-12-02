import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { competitionsApi } from '@/api/endpoints/competitions';
import { useCtxStore } from '@/stores/context.store';
import { apiFetch } from '@/api/client';

const FORMAT_LABELS: Record<string, string> = { league: 'Liga', knockout: 'Copa', league_knockout: 'Liga + Copa', groups_knockout: 'Grupos + Copa', friendly: 'Amistoso' };

export function CompetitionsPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const [seasonName, setSeasonName] = useState('2026');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [createFor, setCreateFor] = useState<string | null>(null);

  const seasonsQ = useQuery({ queryKey: ['seasons', clubId], queryFn: () => competitionsApi.seasons(clubId!), enabled: !!clubId });
  const compsQ = useQuery({ queryKey: ['competitions', clubId], queryFn: () => competitionsApi.list(clubId!), enabled: !!clubId });
  const createSeason = useMutation({ mutationFn: (body: any) => competitionsApi.createSeason(clubId!, body), onSuccess: () => { setSeasonName(String(new Date().getFullYear())); qc.invalidateQueries({ queryKey: ['seasons', clubId] }); } });

  const seasons = seasonsQ.data ?? [];
  const comps = compsQ.data ?? [];
  const activeSeason = seasons.find((s) => s.status === 'active') ?? seasons[0];
  const openSeason = expanded ?? activeSeason?.id ?? null;
  const compsBySeason = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const c of comps) { if (!m.has(c.seasonId)) m.set(c.seasonId, []); m.get(c.seasonId)!.push(c); }
    return m;
  }, [comps]);
  const activeComp = comps.find((c) => c.seasonId === openSeason && (c.status === 'in_progress' || c.status === 'planned')) ?? comps.find((c) => c.seasonId === openSeason);
  const comp = comps.find((c) => c.id === selected) ?? activeComp;
  const matchesQ = useQuery({ queryKey: ['matches', clubId, comp?.id], queryFn: () => competitionsApi.matches(clubId!, comp!.id), enabled: !!comp });
  const standingsQ = useQuery({ queryKey: ['standings', clubId, comp?.id], queryFn: () => competitionsApi.standings(clubId!, comp!.id), enabled: !!comp });
  const detailQ = useQuery({ queryKey: ['comp-detail', clubId, comp?.id], queryFn: () => competitionsApi.detail(clubId!, comp!.id), enabled: !!comp });
  const oppsQ = useQuery({ queryKey: ['opponents', clubId], queryFn: () => competitionsApi.opponents(clubId!), enabled: !!clubId });
  const [oppName, setOppName] = useState('');
  const createOpp = useMutation({ mutationFn: () => competitionsApi.createOpponent(clubId!, { name: oppName }), onSuccess: () => { setOppName(''); oppsQ.refetch(); } });
  const genFx = useMutation({
    mutationFn: (replace: boolean) => competitionsApi.generateFixtures(clubId!, comp!.id, { stageId: detailQ.data!.stages[0].id, startDate: new Date().toISOString().slice(0, 10), replace }),
    onSuccess: () => { matchesQ.refetch(); standingsQ.refetch(); },
  });

  return (
    <div>
      <PageHeader title="Competencias" description="Temporadas y competencias" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            {seasons.length === 0 && <EmptyState title="Sin temporadas" description="Crea una temporada." />}
            {seasons.map((s) => {
              const list = compsBySeason.get(s.id) ?? [];
              const isOpen = openSeason === s.id;
              return (
                <div key={s.id} className="rounded-md border border-border bg-white">
                  <button className="w-full flex items-center justify-between p-3" onClick={() => setExpanded(isOpen ? null : s.id)}>
                    <div className="flex items-center gap-2">{isOpen ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}<span className="font-semibold">{s.name}</span></div>
                    <Badge>{s.status}</Badge>
                  </button>
                  {isOpen && (
                    <div className="p-3 pt-0 space-y-2 border-t border-border">
                      {list.length === 0 && <div className="text-sm text-muted">Sin competencias.</div>}
                      {list.map((c) => (
                        <div key={c.id} className={`rounded-sm border p-3 ${comp?.id === c.id ? 'border-primary' : 'border-border'}`} onClick={() => setSelected(c.id)}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0"><div className="font-medium truncate">{c.name}</div><div className="text-xs text-muted">{FORMAT_LABELS[c.format] ?? c.format} · {c.status}</div></div>
                            <Badge>{FORMAT_LABELS[c.format] ?? c.format}</Badge>
                          </div>
                        </div>
                      ))}
                      <div className="text-xs text-muted pt-1">Temporada {s.name} · {list.length} competencias</div>
                    </div>
                  )}
                </div>
              );
            })}
            {comp && (
              <Card><CardContent className="p-4 space-y-2">
                <h3 className="font-semibold">{comp.name} · Partidos</h3>
                {matchesQ.data?.map((m) => <ResultRow key={m.id} clubId={clubId!} match={m} teams={detailQ.data?.teams ?? []} onSaved={() => { matchesQ.refetch(); standingsQ.refetch(); }} />)}
                {matchesQ.data?.length === 0 && <div className="text-sm text-muted">Sin fixture.</div>}
                <div className="flex gap-2">
                  <Button size="sm" disabled={genFx.isPending || !detailQ.data?.stages?.[0]} onClick={() => genFx.mutate(false)}>{genFx.isPending ? 'Generando...' : 'Generar fixture'}</Button>
                  {genFx.error && (genFx.error as any)?.data?.error?.code === 'FIXTURES_ALREADY_EXIST' && <Button size="sm" variant="danger" onClick={() => genFx.mutate(true)}>Reemplazar</Button>}
                </div>
                <h3 className="font-semibold pt-2">Tabla</h3>
                {standingsQ.data?.map((r: any, i: number) => <div key={r.teamId} className="text-sm flex justify-between"><span>{i + 1}. {r.teamId.slice(0, 6)}</span><span>PJ {r.played} · DG {r.gd} · Pts {r.points}</span></div>)}
              </CardContent></Card>
            )}
          </div>

          <div className="space-y-4">
            <Card><CardContent className="p-4 space-y-2">
              <h3 className="font-semibold">Nueva temporada</h3>
              <div className="space-y-1"><Label>Nombre</Label><Input value={seasonName} onChange={(e) => setSeasonName(e.target.value)} /></div>
              <Button className="w-full" disabled={createSeason.isPending} onClick={() => createSeason.mutate({ name: seasonName, startsOn: `${seasonName}-01-01`, endsOn: `${seasonName}-12-31` })}>
                {createSeason.isPending ? 'Creando...' : 'Crear temporada'}
              </Button>
            </CardContent></Card>
            {openSeason && (
              <Card><CardContent className="p-4 space-y-2">
                <h3 className="font-semibold">Nueva competencia</h3>
                <div className="text-xs text-muted">Se crea en la temporada {seasons.find((s) => s.id === openSeason)?.name}.</div>
                <Button className="w-full" onClick={() => setCreateFor(openSeason)}>Crear competencia</Button>
              </CardContent></Card>
            )}
            <Card><CardContent className="p-4 space-y-2">
              <h3 className="font-semibold">Rivales</h3>
              {oppsQ.data?.map((o: any) => <div key={o.id} className="text-sm">{o.name}</div>)}
              {oppsQ.data?.length === 0 && <div className="text-xs text-muted">Sin rivales.</div>}
              <div className="flex gap-2">
                <Input value={oppName} onChange={(e) => setOppName(e.target.value)} placeholder="Nombre del rival" />
                <Button size="sm" disabled={createOpp.isPending || !oppName} onClick={() => createOpp.mutate()}>Agregar</Button>
              </div>
            </CardContent></Card>
          </div>
        </div>
      )}

      <Dialog open={!!createFor} onOpenChange={(o) => { if (!o) setCreateFor(null); }}>
        <DialogContent>
          <DialogHeader title="Crear competencia" />
          {createFor && <CreateCompForm clubId={clubId!} seasonId={createFor} divisionId={divisionId} onSaved={() => { setCreateFor(null); qc.invalidateQueries({ queryKey: ['competitions', clubId] }); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ResultRow({ clubId, match, teams, onSaved }: { clubId: string; match: any; teams: any[]; onSaved: () => void }) {
  const [h, setH] = useState(match.homeScore ?? 0);
  const [a, setA] = useState(match.awayScore ?? 0);
  const [hp, setHp] = useState(match.homePenalties ?? '');
  const [ap, setAp] = useState(match.awayPenalties ?? '');
  const save = useMutation({
    mutationFn: () => competitionsApi.result(clubId, match.id, { homeScore: h, awayScore: a, homePenalties: hp !== '' ? Number(hp) : undefined, awayPenalties: ap !== '' ? Number(ap) : undefined }),
    onSuccess: onSaved,
  });
  const teamName = (id: string) => { const t = teams.find((x) => x.id === id); return t ? (t.isOwnClub ? 'Propio' : (t.opponentId ?? '').slice(0, 6)) : id.slice(0, 6); };
  return (
    <div className="flex items-center gap-1 text-xs flex-wrap">
      <select className="h-8 rounded-sm border border-border bg-white px-1" value={match.homeTeamId} disabled>
        {teams.map((t) => <option key={t.id} value={t.id}>{teamName(t.id)}</option>)}
      </select>
      <Input className="h-8 w-12" type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
      <span>:</span>
      <Input className="h-8 w-12" type="number" value={a} onChange={(e) => setA(Number(e.target.value))} />
      <select className="h-8 rounded-sm border border-border bg-white px-1" value={match.awayTeamId} disabled>
        {teams.map((t) => <option key={t.id} value={t.id}>{teamName(t.id)}</option>)}
      </select>
      <Input className="h-8 w-12" type="number" placeholder="pH" value={hp} onChange={(e) => setHp(e.target.value)} />
      <Input className="h-8 w-12" type="number" placeholder="pA" value={ap} onChange={(e) => setAp(e.target.value)} />
      <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>OK</Button>
      <Link to={`/matches/${match.id}/sheet`} className="text-primary underline">Preparar</Link>
      {save.error && <span className="text-danger">{(save.error as any)?.data?.error?.message}</span>}
    </div>
  );
}

function CreateCompForm({ clubId, seasonId, divisionId, onSaved }: { clubId: string; seasonId: string; divisionId: string | null; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [format, setFormat] = useState('league');
  const [opponent, setOpponent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: async () => {
      let opponentIds: string[] = [];
      if (opponent) { const o: any = await competitionsApi.createOpponent(clubId, { name: opponent }); opponentIds = [o.id]; }
      return competitionsApi.create(clubId, { seasonId, divisionId, name, format, legs: 1, opponentIds });
    },
    onSuccess: onSaved,
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Formato</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="league">Liga</option><option value="knockout">Copa</option><option value="league_knockout">Liga + Copa</option><option value="friendly">Amistoso</option>
        </select>
      </div>
      {format !== 'friendly' && <div className="space-y-1"><Label>Rival</Label><Input value={opponent} onChange={(e) => setOpponent(e.target.value)} /></div>}
      {error && <div className="text-sm text-danger">{error}</div>}
      <Button className="w-full" disabled={create.isPending || !name || !divisionId} onClick={() => create.mutate()}>{create.isPending ? 'Creando...' : 'Crear'}</Button>
      {!divisionId && <div className="text-xs text-muted">Selecciona una división en el contexto.</div>}
    </div>
  );
}

async function apiFetchBracket(clubId: string, compId: string) {
  return apiFetch<any[]>(`/api/v1/clubs/${clubId}/competitions/${compId}/bracket`);
}