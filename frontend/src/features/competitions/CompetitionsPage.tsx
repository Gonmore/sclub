import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { ChevronDown, ChevronRight, Pencil, ArrowUp, ArrowDown, Minus, FileText, Check } from 'lucide-react';
import { competitionsApi } from '@/api/endpoints/competitions';
import { clubsApi } from '@/api/endpoints/clubs';
import { historyApi } from '@/api/endpoints/history';
import { uploadFile, filesApi } from '@/api/endpoints/files';
import { MatchSheetModal, FORMATIONS } from '@/features/sports-history/MatchSheetModal';
import { useCtxStore } from '@/stores/context.store';

const FORMAT_LABELS: Record<string, string> = { league: 'Liga', knockout: 'Copa', league_knockout: 'Liga + Copa', groups_knockout: 'Grupos + Copa', friendly: 'Amistoso' };

export function CompetitionsPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const [seasonName, setSeasonName] = useState('2026');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [createFor, setCreateFor] = useState<string | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [matchForm, setMatchForm] = useState(false);
  const [rivalEdit, setRivalEdit] = useState<any>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [seasonEdit, setSeasonEdit] = useState<any>(null);
  const [compEdit, setCompEdit] = useState<any>(null);

  const seasonsQ = useQuery({ queryKey: ['seasons', clubId], queryFn: () => competitionsApi.seasons(clubId!), enabled: !!clubId });
  const compsQ = useQuery({ queryKey: ['competitions', clubId, divisionId], queryFn: () => competitionsApi.list(clubId!, { divisionId: divisionId ?? undefined }), enabled: !!clubId });
  const divisionsQ = useQuery({ queryKey: ['divisions', clubId], queryFn: () => clubsApi.divisions(clubId!), enabled: !!clubId });
  const effectiveDivisionId = divisionId ?? divisionsQ.data?.[0]?.id ?? null;
  const createSeason = useMutation({
    mutationFn: (body: any) => competitionsApi.createSeason(clubId!, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons', clubId] }),
    onError: (e: any) => {
      if (e?.data?.error?.code === 'SEASON_EXISTS') {
        qc.invalidateQueries({ queryKey: ['seasons', clubId] });
      }
    },
  });

  const seasons = seasonsQ.data ?? [];
  const comps = compsQ.data ?? [];
  const activeSeason = seasons.find((s) => s.status === 'active') ?? seasons[0];
  const openSeason = expanded ?? activeSeason?.id ?? null;
  const compsBySeason = useMemo(() => { const m = new Map<string, any[]>(); for (const c of comps) { if (!m.has(c.seasonId)) m.set(c.seasonId, []); m.get(c.seasonId)!.push(c); } return m; }, [comps]);
  const activeComp = comps.find((c) => c.seasonId === openSeason && c.status === 'in_progress') ?? comps.find((c) => c.seasonId === openSeason && (c.status === 'planned')) ?? comps.find((c) => c.seasonId === openSeason);
  const comp = comps.find((c) => c.id === selected) ?? activeComp;

  const detailQ = useQuery({ queryKey: ['comp-detail', clubId, comp?.id], queryFn: () => competitionsApi.detail(clubId!, comp!.id), enabled: !!comp });
  const matchesQ = useQuery({ queryKey: ['matches', clubId, comp?.id], queryFn: () => competitionsApi.matches(clubId!, comp!.id), enabled: !!comp });
  const standingsQ = useQuery({ queryKey: ['standings', clubId, comp?.id], queryFn: () => competitionsApi.standings(clubId!, comp!.id), enabled: !!comp });

  const grouped = useMemo(() => {
    const m = new Map<number, any[]>();
    for (const x of matchesQ.data ?? []) { if (x.matchday == null) continue; const k = x.matchday; if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); }
    for (const [, arr] of m) arr.sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? '') || a.id.localeCompare(b.id));
    return m;
  }, [matchesQ.data]);
  const days = [...grouped.keys()].sort((a, b) => a - b);
  const dayStatus = (d: number) => {
    const ms = grouped.get(d) ?? [];
    return ms.length > 0 && ms.every((m) => m.status === 'finished') ? 'completed' : ms.some((m) => m.status === 'live') ? 'in_progress' : 'pending';
  };
  const lastCompleted = days.filter((d) => dayStatus(d) === 'completed').pop();
  const defaultDay = lastCompleted != null && grouped.has(lastCompleted + 1) ? lastCompleted + 1 : days[0];
  const activeDay = day !== null && grouped.has(day) ? day : defaultDay;

  const genFx = useMutation({ mutationFn: (replace: boolean) => competitionsApi.generateFixtures(clubId!, comp!.id, { stageId: detailQ.data!.stages[0].id, startDate: new Date().toISOString().slice(0, 10), replace }), onSuccess: () => { matchesQ.refetch(); standingsQ.refetch(); } });
  const markDay = useMutation({ mutationFn: ({ md, status }: { md: number; status: string }) => competitionsApi.setMatchdayStatus(clubId!, comp!.id, md, status), onSuccess: () => { matchesQ.refetch(); standingsQ.refetch(); } });

  const dayInfo = (d: number) => {
    const ms = grouped.get(d) ?? [];
    const date = ms[0]?.scheduledAt?.slice(0, 10) ?? '—';
    const status = ms.length > 0 && ms.every((m) => m.status === 'finished') ? 'completed' : ms.some((m) => m.status === 'live') ? 'in_progress' : 'pending';
    return { date, status };
  };

  const prizes = detailQ.data?.competition?.prizes ?? [];
  const releg = detailQ.data?.competition?.relegations;

  return (
    <div>
      <PageHeader title="Competencias" description="Temporadas y competencias" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club" />}
      {clubId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-3">
            {seasons.length === 0 && <EmptyState title="Sin temporadas" description="Crea una temporada." />}
            {seasons.map((s) => {
              const list = compsBySeason.get(s.id) ?? []; const isOpen = openSeason === s.id;
              return (
                <div key={s.id} className="rounded-md border border-border bg-white">
                  <div className="flex items-center gap-1 p-3">
                    <button className="flex flex-1 items-center justify-between min-w-0" onClick={() => setExpanded(isOpen ? null : s.id)}>
                      <span className="flex items-center gap-2 min-w-0">{isOpen ? <ChevronDown className="h-5 w-5 shrink-0" /> : <ChevronRight className="h-5 w-5 shrink-0" />}<span className="font-semibold truncate">{s.name}</span></span>
                      <Badge>{s.status}</Badge>
                    </button>
                    <button type="button" className="text-primary shrink-0 p-1" aria-label="Editar temporada" onClick={(e) => { e.stopPropagation(); setSeasonEdit(s); }}><Pencil className="h-5 w-5" /></button>
                  </div>
                  {isOpen && (
                    <div className="p-3 pt-0 space-y-2 border-t border-border">
                      {list.length === 0 && <div className="text-sm text-muted">Sin competencias.</div>}
                      {list.map((c) => (
                        <div key={c.id} className={`rounded-sm border p-3 ${comp?.id === c.id ? 'border-primary' : 'border-border'}`} onClick={() => setSelected(c.id)}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium truncate">{c.name}</div>
                              <div className="text-xs text-muted">{FORMAT_LABELS[c.format] ?? c.format} · {c.status}</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge>{FORMAT_LABELS[c.format] ?? c.format}</Badge>
                              <button type="button" className="text-primary p-1" aria-label="Editar competencia" onClick={(e) => { e.stopPropagation(); setCompEdit(c); }}><Pencil className="h-4 w-4" /></button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {comp && (
              <>
                <Card><CardContent className="p-4 space-y-2">
                  <div className="flex flex-col items-center gap-1">
                    {days.length > 0 ? <>
                      <div className="flex items-center gap-3">
                        <Button size="sm" disabled={activeDay === days[0]} onClick={() => setDay(days[days.indexOf(activeDay) - 1])}>‹</Button>
                        <span className="text-sm font-medium">Jornada {activeDay} / {days[days.length - 1]}</span>
                        <Button size="sm" disabled={activeDay === days[days.length - 1]} onClick={() => setDay(days[days.indexOf(activeDay) + 1])}>›</Button>
                      </div>
                      <span className="text-xs text-muted">{dayInfo(activeDay).date} · <span className="capitalize">{dayInfo(activeDay).status}</span></span>
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" disabled={markDay.isPending} onClick={() => markDay.mutate({ md: activeDay, status: 'completed' })}>Completar</Button>
                        <Button size="sm" variant="outline" disabled={markDay.isPending} onClick={() => markDay.mutate({ md: activeDay, status: 'in_progress' })}>En progreso</Button>
                        <Button size="sm" variant="outline" disabled={markDay.isPending} onClick={() => markDay.mutate({ md: activeDay, status: 'pending' })}>Pendiente</Button>
                      </div>
                    </> : <span className="text-sm text-muted">Sin jornadas</span>}
                  </div>
                  <h3 className="font-semibold">Partidos</h3>
                  {(grouped.get(activeDay) ?? []).map((m) => <ResultRow key={m.id} clubId={clubId!} match={m} canPrepare={m.isOwnMatch} onHistory={() => setHistoryId(m.id)} onSaved={() => { matchesQ.refetch(); standingsQ.refetch(); }} />)}
                  <div className="flex gap-2">
                    <Button size="sm" disabled={genFx.isPending || !detailQ.data?.stages?.[0]} onClick={() => genFx.mutate(false)}>Generar fixture</Button>
                    {genFx.error && (genFx.error as any)?.data?.error?.code === 'FIXTURES_ALREADY_EXIST' && <Button size="sm" variant="danger" onClick={() => genFx.mutate(true)}>Reemplazar</Button>}
                    <Button size="sm" variant="outline" onClick={() => setMatchForm(true)}>Agregar partido</Button>
                  </div>
                  {genFx.error && <div className="text-xs text-danger">{(genFx.error as any)?.data?.error?.message}</div>}
                </CardContent></Card>

                <Card><CardContent className="p-4">
                  <h3 className="font-semibold mb-2">Tabla</h3>
                  {(standingsQ.data ?? []).map((r: any, i: number) => {
                    const pos = i + 1;
                    const old = r.prevPosition;
                    const totalTeams = standingsQ.data?.length ?? 0;
                    const resolved = (p: number) => p > 0 ? p : totalTeams + p + 1;
                    const isNegativePrize = (prizes ?? []).some((p: any) => p.position < 0 && resolved(p.position) === pos);
                    const positivePrize = (prizes ?? []).find((p: any) => p.position > 0 && p.position === pos);
                    const isDirectReleg = releg ? pos >= resolved(releg.directTo) : false;
                    const isIndirectReleg = releg?.indirectTo != null ? pos >= resolved(releg.indirectTo) && !isDirectReleg : false;
                    const isRelegation = isNegativePrize || isDirectReleg || isIndirectReleg;
                    const rowBg = !isRelegation && positivePrize ? 'bg-green-100' : isRelegation ? 'bg-red-100' : '';
                    return <div key={r.teamId} className={`text-sm flex items-center justify-between gap-2 border-b border-border px-2 py-1 ${rowBg}`}>
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="truncate">{pos}. {r.name}</span>
                        {old == null || old === pos ? <Minus className="h-4 w-4 text-muted shrink-0" /> : pos < old ? <span className="inline-flex shrink-0 items-center gap-0.5 text-success"><ArrowUp className="h-4 w-4" />{old - pos}</span> : <span className="inline-flex shrink-0 items-center gap-0.5 text-danger"><ArrowDown className="h-4 w-4" />{pos - old}</span>}
                      </div>
                      <span className="shrink-0">PJ {r.played} · DG {r.gd} · Pts {r.points}</span>
                    </div>;
                  })}
                  {(standingsQ.data ?? []).length === 0 && <div className="text-sm text-muted">Sin tabla (amistoso).</div>}
                  {(standingsQ.data ?? []).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-success/40 bg-green-100 px-2 py-1"><span className="h-3 w-3 rounded-sm bg-green-300" />Puestos con premio</span>
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-danger/40 bg-red-100 px-2 py-1"><span className="h-3 w-3 rounded-sm bg-red-300" />Puestos de descenso</span>
                    </div>
                  )}
                </CardContent></Card>

                <Card><CardContent className="p-4">
                  <h3 className="font-semibold mb-2">Rivales</h3>
                  <RivalsGrid clubId={clubId!} compId={comp.id} teams={detailQ.data?.teams ?? []} comps={comps} onChanged={() => { detailQ.refetch(); matchesQ.refetch(); standingsQ.refetch(); }} onEdit={setRivalEdit} />
                  <div className="mt-3"><AddRival clubId={clubId!} compId={comp.id} onChanged={() => { detailQ.refetch(); matchesQ.refetch(); }} /></div>
                </CardContent></Card>
              </>
            )}
          </div>

          <div className="space-y-4">
            <Card><CardContent className="p-4 space-y-2">
              <h3 className="font-semibold">Nueva temporada</h3>
              <Button className="w-full" onClick={() => setSeasonEdit({ id: null, name: '', startsOn: '', endsOn: '', status: 'planned' })}>Crear temporada</Button>
            </CardContent></Card>
            <Card><CardContent className="p-4 space-y-2">
              <h3 className="font-semibold">Nueva competencia</h3>
              {!effectiveDivisionId && <div className="text-xs text-warning">Selecciona una división para crear la competencia.</div>}
              <Button className="w-full" onClick={() => setCreateFor(openSeason)}>Crear competencia</Button>
            </CardContent></Card>
          </div>
        </div>
      )}

      <Dialog open={createFor !== null} onOpenChange={(o) => { if (!o) setCreateFor(null); }}>
        <DialogContent>
          <DialogHeader title="Crear competencia" />
          {createFor && <CompetitionWizard clubId={clubId!} seasonId={createFor} seasons={seasons} divisionId={divisionId} divisions={divisionsQ.data} comps={comps} onSaved={() => { setCreateFor(null); qc.invalidateQueries({ queryKey: ['competitions', clubId] }); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!seasonEdit} onOpenChange={(o) => { if (!o) setSeasonEdit(null); }}>
        <DialogContent>
          <DialogHeader title={seasonEdit?.id ? 'Editar temporada' : 'Nueva temporada'} />
          {seasonEdit && <SeasonForm clubId={clubId!} season={seasonEdit} onSaved={() => { setSeasonEdit(null); qc.invalidateQueries({ queryKey: ['seasons', clubId] }); qc.invalidateQueries({ queryKey: ['competitions', clubId] }); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!compEdit} onOpenChange={(o) => { if (!o) setCompEdit(null); }}>
        <DialogContent>
          <DialogHeader title="Editar competencia" />
          {compEdit && <CompetitionForm clubId={clubId!} comp={compEdit} onSaved={() => { setCompEdit(null); qc.invalidateQueries({ queryKey: ['competitions', clubId] }); detailQ.refetch(); standingsQ.refetch(); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={matchForm} onOpenChange={setMatchForm}>
        <DialogContent>
          <DialogHeader title="Agregar partido" />
          {comp && detailQ.data?.stages?.[0] && <MatchForm clubId={clubId!} compId={comp.id} stageId={detailQ.data.stages[0].id} teams={detailQ.data.teams} defaultDay={activeDay} onSaved={() => { setMatchForm(false); matchesQ.refetch(); standingsQ.refetch(); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!rivalEdit} onOpenChange={(o) => { if (!o) setRivalEdit(null); }}>
        <DialogContent>
          <DialogHeader title="Editar rival" />
          {rivalEdit && <RivalForm clubId={clubId!} team={rivalEdit} onSaved={() => { setRivalEdit(null); detailQ.refetch(); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyId} onOpenChange={(o) => { if (!o) setHistoryId(null); }}>
        <DialogContent>
          <DialogHeader title="Historial del partido" />
          {historyId && <MatchHistory clubId={clubId!} matchId={historyId} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ResultRow({ clubId, match, canPrepare, onSaved, onHistory }: any) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const done = match.status === 'finished' && !editing;
  const [h, setH] = useState(match.homeScore ?? 0);
  const [a, setA] = useState(match.awayScore ?? 0);
  const save = useMutation({ mutationFn: () => competitionsApi.result(clubId, match.id, { homeScore: h, awayScore: a }), onSuccess: () => { setEditing(false); onSaved(); } });
  const own = canPrepare;
  const icon = done && own ? 'note' : done ? 'edit' : 'ok';
  return (
    <div className={`flex flex-col gap-1 text-sm ${own ? 'border-2 border-primary rounded-sm p-2' : ''}`}>
      <div className="flex items-center gap-2 w-full">
        <span className="flex-1 truncate">{match.homeName}</span>
        {done ? <span className="font-medium">{match.homeScore}</span> : <Input className="h-8 w-12" type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />}
        <span>:</span>
        {done ? <span className="font-medium">{match.awayScore}</span> : <Input className="h-8 w-12" type="number" value={a} onChange={(e) => setA(Number(e.target.value))} />}
        <span className="flex-1 truncate text-right">{match.awayName}</span>
        {icon === 'note' ? <button onClick={onHistory} className="text-primary shrink-0" aria-label="Historial"><FileText className="h-5 w-5" /></button>
          : icon === 'edit' ? <button onClick={() => setEditing(true)} className="text-primary shrink-0" aria-label="Editar"><Pencil className="h-5 w-5" /></button>
          : <button onClick={() => save.mutate()} disabled={save.isPending} className="text-primary shrink-0" aria-label="Check"><Check className="h-5 w-5" /></button>}
        {save.error && <span className="text-danger text-xs">{(save.error as any)?.data?.error?.message}</span>}
      </div>
      {own && !done && <div className="flex justify-center"><Button size="sm" onClick={() => setOpen(true)}>Convocar</Button></div>}
      {open && <MatchSheetModal clubId={clubId} matchId={match.id} onClose={() => setOpen(false)} />}
    </div>
  );
}

function MatchForm({ clubId, compId, stageId, teams, defaultDay, onSaved }: any) {
  const [home, setHome] = useState(teams[0]?.id ?? '');
  const [away, setAway] = useState(teams[1]?.id ?? '');
  const [md, setMd] = useState(String(defaultDay ?? ''));
  const [dt, setDt] = useState('');
  const create = useMutation({ mutationFn: () => competitionsApi.createMatch(clubId, compId, { stageId, homeTeamId: home, awayTeamId: away, matchday: md ? Number(md) : undefined, scheduledAt: dt ? new Date(dt).toISOString() : undefined }), onSuccess: onSaved });
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Equipo local</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={home} onChange={(e) => setHome(e.target.value)}>{teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div className="space-y-1"><Label>Equipo visitante</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={away} onChange={(e) => setAway(e.target.value)}>{teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label>Jornada</Label><Input type="number" value={md} onChange={(e) => setMd(e.target.value)} /></div>
        <div className="space-y-1"><Label>Fecha/hora (opcional)</Label><Input type="datetime-local" value={dt} onChange={(e) => setDt(e.target.value)} /></div>
      </div>
      {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message}</div>}
      <Button className="w-full" disabled={create.isPending || !home || !away} onClick={() => create.mutate()}>{create.isPending ? 'Agregando...' : 'Agregar partido'}</Button>
    </div>
  );
}

function RivalsGrid({ teams, onEdit, onChanged }: any) {
  const [name, setName] = useState('');
  const others = (teams ?? []).filter((t: any) => !t.isOwnClub);
  const create = useMutation({ mutationFn: async () => { const o: any = await competitionsApi.createOpponent((teams as any)[0]?.clubId, { name }); return o; }, onSuccess: () => { setName(''); onChanged(); } });
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {others.map((t: any) => (
        <div key={t.id} className="rounded-sm border border-border p-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 rounded-sm border border-border bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
              <RivalLogo logoFileId={t.logoFileId} name={t.name} />
            </div>
            <span className="text-sm truncate">{t.name}</span>
          </div>
          <button className="text-primary shrink-0" aria-label="Editar" onClick={() => onEdit(t)}><Pencil className="h-4 w-4" /></button>
        </div>
      ))}
      {others.length === 0 && <div className="text-xs text-muted col-span-2">Sin rivales.</div>}
    </div>
  );
}

function AddRival({ clubId, onChanged }: any) {
  const [name, setName] = useState('');
  const create = useMutation({ mutationFn: () => competitionsApi.createOpponent(clubId, { name }), onSuccess: () => { setName(''); onChanged(); } });
  return (
    <div className="flex gap-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del rival" />
      <Button size="sm" disabled={create.isPending || !name} onClick={() => create.mutate()}>Agregar rival</Button>
      {create.error && <span className="text-xs text-danger">{(create.error as any)?.data?.error?.message}</span>}
    </div>
  );
}


function RivalLogo({ logoFileId, name }: { logoFileId?: string | null; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!logoFileId) { setUrl(null); return; }
    filesApi.url(logoFileId).then((r) => { if (alive) setUrl(r.url); }).catch(() => {});
    return () => { alive = false; };
  }, [logoFileId]);
  if (url) return <img src={url} alt={name} className="h-full w-full object-contain" />;
  return <span className="text-[10px] text-muted">{(name || '?').slice(0, 2).toUpperCase()}</span>;
}
function RivalForm({ clubId, team, onSaved }: any) {
  const [name, setName] = useState(team.name);
  const [active, setActive] = useState(team.isActive);
  const [logoFileId, setLogoFileId] = useState<string | null>(team.logoFileId ?? team.opponentLogoFileId ?? null);
  const [logoUrl, setLogoUrl] = useState<string | null>(team.logoUrl ?? team.opponentLogoUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!logoFileId || logoUrl) return;
    filesApi.url(logoFileId).then((r) => setLogoUrl(r.url)).catch(() => {});
  }, [logoFileId, logoUrl]);
  const save = useMutation({ mutationFn: () => competitionsApi.updateOpponent(clubId, team.opponentId, { name, isActive: active, logoFileId }), onSuccess: onSaved, onError: (e: any) => setError(e?.data?.error?.message ?? 'Error') });
  const relegate = useMutation({ mutationFn: () => competitionsApi.relegate(clubId, team.competitionId, team.id), onSuccess: onSaved });
  async function onLogo(e: any) {
    const f = e.target.files?.[0]; if (!f) return;
    setUploading(true); setError(null);
    try {
      const id = await uploadFile(f, { purpose: 'opponent_logo', clubId });
      setLogoFileId(id);
      const u = await filesApi.url(id); setLogoUrl(u.url);
    } catch (err: any) { setError(err?.data?.error?.message ?? err?.message ?? 'Error subiendo logo'); }
    finally { setUploading(false); e.target.value = ''; }
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1">
        <Label>Logo</Label>
        <div className="flex items-center gap-3">
          <div className="h-14 w-14 rounded-sm border border-border bg-slate-50 overflow-hidden flex items-center justify-center text-xs text-muted">
            {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-contain" /> : <span>Sin logo</span>}
          </div>
          <label className="inline-flex cursor-pointer items-center rounded-sm border border-border px-3 py-2 text-sm hover:bg-slate-50">
            {uploading ? 'Subiendo...' : 'Subir logo'}
            <input type="file" accept="image/*" className="sr-only" onChange={onLogo} disabled={uploading} />
          </label>
        </div>
      </div>
      <div className="flex items-center gap-2"><Label>Activo</Label><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></div>
      {(error || save.error) && <div className="text-sm text-danger">{error ?? (save.error as any)?.data?.error?.message}</div>}
      <div className="flex flex-col sm:flex-row gap-2">
        <Button className="flex-1" disabled={save.isPending || uploading} onClick={() => save.mutate()}>Guardar</Button>
        {team.status !== 'relegated' && <Button variant="danger" disabled={relegate.isPending} onClick={() => relegate.mutate()}>Relegar</Button>}
      </div>
    </div>
  );
}

function MatchHistory({ clubId, matchId }: { clubId: string; matchId: string }) {
  const q = useQuery({ queryKey: ['sheet', clubId, matchId], queryFn: () => historyApi.sheet(clubId, matchId) });
  if (!q.data) return <div className="text-sm text-muted">Cargando...</div>;
  const sheet = q.data;
  const match = sheet.match;
  const clubName = (sheet as any).club?.name ?? match?.homeName ?? 'Mi equipo';
  const rival = match?.homeName && match.homeName !== clubName ? match.homeName : (match?.awayName && match.awayName !== clubName ? match.awayName : (match?.awayName || match?.homeName || 'Rival'));
  const callups = (sheet.callups ?? []).filter((c: any) => c.athleteStatus !== 'inactive');
  const nameOf = (id: string | null | undefined) => {
    if (!id) return 'Rival';
    const c = callups.find((x: any) => x.athleteId === id);
    return [c?.firstName, c?.lastName].filter(Boolean).join(' ') || c?.athleteId?.slice(0, 8) || id.slice(0, 8);
  };
  const formation = match?.formation && FORMATIONS[match.formation] ? match.formation : '4-3-3';
  const slots = FORMATIONS[formation] ?? FORMATIONS['4-3-3'];
  const startersBySlot = new Map<number, any>();
  for (const c of callups) if (c.isStarter && typeof c.slotIndex === 'number') startersBySlot.set(c.slotIndex, c);
  const subs = callups.filter((c: any) => !c.isStarter);
  const eventTypeName = (id: string) => sheet.discipline?.eventTypes?.find((e: any) => e.id === id)?.code ?? '';
  const eventIcon = (code: string) => {
    if (code === 'goal') return <span className="text-success font-bold">⚽</span>;
    if (code === 'own_goal') return <span className="text-danger font-bold">🔴</span>;
    if (code === 'substitution') return <span className="text-info font-bold">↻</span>;
    if (code === 'yellow_card') return <span className="text-warning font-bold">🟨</span>;
    if (code === 'red_card') return <span className="text-danger font-bold">🟥</span>;
    return <span className="text-muted">•</span>;
  };
  const eventText = (e: any) => {
    const code = eventTypeName(e.eventTypeId);
    if (code === 'goal') return `Gol de ${nameOf(e.athleteId)}${e.relatedAthleteId ? ` (asist. ${nameOf(e.relatedAthleteId)})` : ''}${e.notes ? ` · ${e.notes}` : ''}`;
    if (code === 'own_goal') return `Gol en contra${e.notes ? ` · ${e.notes}` : ''}`;
    if (code === 'substitution') return `Sustitución: entra ${nameOf(e.athleteId)} (banquillo)${e.relatedAthleteId ? `, sale ${nameOf(e.relatedAthleteId)} (titular)` : ''}`;
    if (code === 'yellow_card') return `Tarjeta amarilla: ${nameOf(e.athleteId)}`;
    if (code === 'red_card') return `Tarjeta roja: ${nameOf(e.athleteId)}`;
    return `${code || 'Evento'}${e.athleteId ? `: ${nameOf(e.athleteId)}` : ''}${e.notes ? ` · ${e.notes}` : ''}`;
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="font-medium text-center">{clubName} {match?.homeScore ?? '-'} : {match?.awayScore ?? '-'} {rival}</div>

      <div className="space-y-2">
        <div className="font-semibold">Convocatoria / Alineación</div>
        <div className="relative w-full overflow-hidden rounded-sm border border-border bg-green-800" style={{ aspectRatio: '2 / 3' }}>
          <img src="/img/futbol.jpg" alt="Cancha" className="absolute inset-0 h-full w-full object-cover opacity-80 pointer-events-none" />
          {slots.map((s, idx) => {
            const c = startersBySlot.get(idx);
            const jersey = c?.jerseyNumber ?? (c ? '?' : null);
            const initials = c ? `${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() : '';
            const leftBadges = c ? sheet.events
              .filter((e: any) => e.athleteId === c.athleteId || e.relatedAthleteId === c.athleteId)
              .map((e: any) => {
                const code = eventTypeName(e.eventTypeId);
                if (code === 'goal' && e.athleteId === c.athleteId) return { key: e.id, emoji: '⚽', title: `${e.minute}' gol` };
                if (code === 'goal' && e.relatedAthleteId === c.athleteId) return { key: e.id + '-assist', emoji: '👟', title: `${e.minute}' asistencia` };
                if (code === 'yellow_card' && e.athleteId === c.athleteId) return { key: e.id, emoji: '🟨', title: `${e.minute}' amarilla` };
                if (code === 'red_card' && e.athleteId === c.athleteId) return { key: e.id, emoji: '🟥', title: `${e.minute}' roja` };
                if (code === 'substitution' && e.athleteId === c.athleteId) return { key: e.id + '-in', emoji: '🔄', title: `${e.minute}' entra` };
                if (code === 'substitution' && e.relatedAthleteId === c.athleteId) return { key: e.id + '-out', emoji: '↩️', title: `${e.minute}' sale` };
                return null;
              })
              .filter(Boolean) as { key: string; emoji: string; title: string }[] : [];

            return (
              <div key={idx} className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                <div className={`relative h-10 w-10 sm:h-12 sm:w-12 rounded-full border-2 shadow flex items-center justify-center text-[10px] font-bold ${c ? 'border-white bg-slate-700 text-white' : 'border-white/90 bg-white/70 text-slate-700'}`}>
                  <div className="h-full w-full rounded-full overflow-hidden flex items-center justify-center">
                    {c ? (c.avatarUrl ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" /> : <span>{initials || '•'}</span>) : <span>{s.role}</span>}
                  </div>
                  {c && <span className="absolute -top-1 -right-1 min-w-[18px] rounded-full bg-amber-400 px-1 text-center text-[9px] font-bold leading-4 text-slate-900 shadow">{jersey ?? '-'}</span>}
                  {leftBadges.length > 0 && (
                    <div className="absolute -top-1 -left-1 flex flex-col gap-0.5">
                      {leftBadges.map((b) => <span key={b.key} className="rounded-full bg-black/70 px-1 text-[9px] leading-4 text-white shadow" title={b.title}>{b.emoji}</span>)}
                    </div>
                  )}
                </div>
                {c && <span className="mt-1 max-w-[84px] truncate rounded bg-black/65 px-1 text-[9px] leading-4 text-white">{nameOf(c.athleteId)}</span>}
              </div>
            );
          })}
        </div>
        {subs.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted">Suplentes</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {subs.map((c: any) => (
                <div key={c.id} className="flex items-center gap-2 rounded-sm border border-border bg-white p-2">
                  <span className="min-w-[24px] rounded-full bg-amber-400 px-1 text-center text-[10px] font-bold text-slate-900">{c.jerseyNumber ?? '-'}</span>
                  <span className="truncate text-xs">{nameOf(c.athleteId)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {callups.length === 0 && <div className="text-muted">Sin convocados.</div>}
      </div>

      <div className="space-y-2">
        <div className="font-semibold">Eventos</div>
        {sheet.events?.length ? (
          <div className="space-y-1">
            {sheet.events.map((e: any) => (
              <div key={e.id} className="flex items-start gap-2 border-b border-border py-1.5">
                <span className="shrink-0">{eventIcon(eventTypeName(e.eventTypeId))}</span>
                <span className="min-w-[36px] shrink-0 text-xs text-muted">{e.minute}'</span>
                <span className="text-xs">{eventText(e)}</span>
              </div>
            ))}
          </div>
        ) : <div className="text-muted">Sin eventos.</div>}
      </div>
    </div>
  );
}
function SeasonForm({ clubId, season, onSaved }: any) {
  const isCreate = !season?.id;
  const [name, setName] = useState(season?.name ?? '');
  const [startsOn, setStartsOn] = useState(season?.startsOn ?? '');
  const [endsOn, setEndsOn] = useState(season?.endsOn ?? '');
  const [status, setStatus] = useState(season?.status ?? 'planned');
  const update = useMutation({ mutationFn: () => competitionsApi.updateSeason(clubId, season.id, { name: name.trim(), startsOn, endsOn, status }), onSuccess: onSaved });
  const create = useMutation({ mutationFn: () => competitionsApi.createSeason(clubId, { name: name.trim(), startsOn, endsOn }), onSuccess: onSaved });
  const save = isCreate ? create : update;
  return (
    <div className="space-y-3">
      {isCreate && <div className="rounded-sm border border-border bg-slate-50 p-2 text-xs text-muted">Esta temporada se creará para todas las divisiones del club.</div>}
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label>Inicio</Label><Input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} /></div>
        <div className="space-y-1"><Label>Fin</Label><Input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label>Estado</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="planned">Futura / planificada</option>
          <option value="active">Activa</option>
          <option value="closed">Pasada / cerrada</option>
        </select>
        {!isCreate && status === 'closed' && season.status !== 'closed' && <div className="text-xs text-warning">Al cerrar se validará que no queden partidos abiertos y se generarán snapshots.</div>}
      </div>
      {save.error && <div className="text-sm text-danger">{(save.error as any)?.data?.error?.message}</div>}
      <div className="flex flex-col sm:flex-row gap-2">
        <Button className="flex-1" disabled={save.isPending || !name.trim() || !startsOn || !endsOn || endsOn < startsOn} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : isCreate ? 'Crear temporada' : 'Guardar temporada'}</Button>
        <Button variant="ghost" onClick={onSaved}>Cancelar</Button>
      </div>
    </div>
  );
}function CompetitionForm({ clubId, comp, onSaved }: any) {
  const [name, setName] = useState(comp.name);
  const [status, setStatus] = useState(comp.status);
  const [prizes, setPrizes] = useState<any[]>(() => comp.prizes?.length ? comp.prizes.map((p: any) => ({ ...p, sporting: p.sporting ?? '', economic: p.economic ?? '' })) : [
    { position: 1, sporting: 'Ascenso', economic: '' },
    { position: 2, sporting: 'Ascenso indirecto', economic: '' },
    { position: -2, sporting: 'Descenso indirecto', economic: '' },
    { position: -1, sporting: 'Descenso directo', economic: '' },
  ]);
  const [directTo, setDirectTo] = useState(comp.relegations?.directTo ? String(comp.relegations.directTo) : '');
  const [indirectTo, setIndirectTo] = useState(comp.relegations?.indirectTo ? String(comp.relegations.indirectTo) : '');
  const save = useMutation({
    mutationFn: () => competitionsApi.update(clubId, comp.id, {
      name: name.trim(), status,
      prizes: prizes.filter((p) => p.position).map((p) => ({ position: Number(p.position), sporting: p.sporting || null, economic: p.economic || null })),
      relegations: directTo ? { directTo: Number(directTo), indirectTo: indirectTo ? Number(indirectTo) : null } : null,
    }),
    onSuccess: onSaved,
  });
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Estado</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="planned">Futura / planificada</option>
          <option value="in_progress">En curso / activa</option>
          <option value="finished">Pasada / finalizada</option>
        </select>
      </div>
      <div className="space-y-2">
        <Label>Premios / ascensos y descensos</Label>
        <div className="text-xs text-muted">1º ascenso, 2º ascenso indirecto, penúltimo descenso indirecto y último descenso directo. Posiciones negativas: -1 = último, -2 = penúltimo.</div>
        {prizes.map((p, i) => (
          <div key={i} className="flex gap-2 items-center">
            <Input className="h-9 w-16" type="number" value={p.position} onChange={(e) => setPrizes(prizes.map((x, j) => j === i ? { ...x, position: Number(e.target.value) } : x))} />
            <Input className="h-9" placeholder="Deportivo" value={p.sporting} onChange={(e) => setPrizes(prizes.map((x, j) => j === i ? { ...x, sporting: e.target.value } : x))} />
            <Input className="h-9" placeholder="Económico" value={p.economic} onChange={(e) => setPrizes(prizes.map((x, j) => j === i ? { ...x, economic: e.target.value } : x))} />
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => setPrizes([...prizes, { position: prizes.length + 1, sporting: '', economic: '' }])}>+ Premio</Button>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1"><Label>Descenso directo (desde)</Label><Input className="h-9" type="number" value={directTo} onChange={(e) => setDirectTo(e.target.value)} /></div>
          <div className="space-y-1"><Label>Indirecto (desde)</Label><Input className="h-9" type="number" value={indirectTo} onChange={(e) => setIndirectTo(e.target.value)} /></div>
        </div>
      </div>
      {save.error && <div className="text-sm text-danger">{(save.error as any)?.data?.error?.message}</div>}
      <div className="flex flex-col sm:flex-row gap-2">
        <Button className="flex-1" disabled={save.isPending || !name.trim()} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : 'Guardar competencia'}</Button>
        <Button variant="ghost" onClick={onSaved}>Cancelar</Button>
      </div>
    </div>
  );
}

function CompetitionWizard({ clubId, seasonId: initialSeasonId, seasons, divisionId: initialDivisionId, divisions, comps, onSaved }: any) {
  const [step, setStep] = useState(1);
  const [seasonId, setSeasonId] = useState(initialSeasonId ?? '');
  const [divisionSel, setDivisionSel] = useState<string | null>(initialDivisionId ?? null);
  const [name, setName] = useState('');
  const [format, setFormat] = useState('league');
  const [status, setStatus] = useState('planned');
  const [rivals, setRivals] = useState<string[]>(['']);
  const [legs, setLegs] = useState(1);
  const [prizes, setPrizes] = useState<any[]>([
    { position: 1, sporting: 'Ascenso', economic: '' },
    { position: 2, sporting: 'Ascenso indirecto', economic: '' },
    { position: -2, sporting: 'Descenso indirecto', economic: '' },
    { position: -1, sporting: 'Descenso directo', economic: '' },
  ]);
  const [directTo, setDirectTo] = useState('');
  const [indirectTo, setIndirectTo] = useState('');
  const [qualifiers, setQualifiers] = useState('8');
  const [knockoutTeams, setKnockoutTeams] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: async () => {
      if (!divisionSel) { setError('Selecciona una división para crear la competencia'); throw new Error('division'); }
      const opponentIds: string[] = [];
      for (const rivalName of rivals.map((r) => r.trim()).filter(Boolean)) {
        const o: any = await competitionsApi.createOpponent(clubId, { name: rivalName });
        opponentIds.push(o.id);
      }
      return competitionsApi.create(clubId, {
        seasonId, divisionId: divisionSel ?? '', name, format, status, legs, opponentIds, teamCount: opponentIds.length + 1,
        prizes: prizes.filter((p) => p.position).map((p) => ({ position: p.position, sporting: p.sporting || null, economic: p.economic || null })),
        relegations: directTo ? { directTo: Number(directTo), indirectTo: indirectTo ? Number(indirectTo) : null } : undefined,
        qualifiers: format === 'league_knockout' ? Number(qualifiers) : undefined,
        knockoutTeams: format === 'knockout' ? knockoutTeams : undefined,
      });
    },
    onSuccess: onSaved,
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });
  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-xs">{[1,2,3,4].map((s) => <span key={s} className={step === s ? 'font-bold text-primary' : 'text-muted'}>Paso {s}</span>)}</div>
      {error && <div className="text-sm text-danger">{error}</div>}
      {step === 1 && <div className="space-y-3">
        <div className="space-y-1"><Label>Temporada</Label>
          <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
            <option value="">Selecciona una temporada...</option>
            {(seasons ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.status})</option>)}
          </select>
          {(seasons ?? []).length === 0 && <div className="text-xs text-muted">Crea una temporada primero.</div>}
        </div>
        <div className="space-y-1"><Label>División</Label>
          <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={divisionSel ?? ''} onChange={(e) => setDivisionSel(e.target.value || null)}>
            <option value="">Selecciona una división...</option>
            {(divisions ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          {(divisions ?? []).length === 0 && <div className="text-xs text-muted">No hay divisiones activas. Crea una antes.</div>}
        </div>
        <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="space-y-1"><Label>Formato</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={format} onChange={(e) => setFormat(e.target.value)}><option value="league">Liga</option><option value="knockout">Copa</option><option value="league_knockout">Liga + Copa</option><option value="friendly">Amistoso</option></select></div>
        <div className="space-y-1"><Label>Estado</Label>
          <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="planned">Futura / planificada</option>
            <option value="in_progress">En curso / activa</option>
            <option value="finished">Pasada / finalizada</option>
          </select>
        </div>
        <Button className="w-full" disabled={!name.trim() || !seasonId} onClick={() => setStep(2)}>Continuar</Button>
      </div>}
      {step === 2 && <div className="space-y-3">
        <div className="text-sm text-muted">Opcional. Agrega los rivales iniciales; puedes editarlos después.</div>
        <div className="space-y-2">
          {rivals.map((rival, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="flex-1 space-y-1"><Label>Rival {i + 1}</Label><Input value={rival} onChange={(e) => setRivals(rivals.map((r, j) => j === i ? e.target.value : r))} placeholder="Nombre del rival" /></div>
              {i === rivals.length - 1 && <Button type="button" size="sm" variant="outline" className="mt-5" aria-label="Agregar rival" onClick={() => setRivals([...rivals, ''])}>+</Button>}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2"><Button className="flex-1" onClick={() => setStep(3)}>Continuar</Button><Button variant="ghost" onClick={() => setStep(1)}>Atrás</Button><Button variant="outline" onClick={() => setStep(4)}>Omitir</Button></div>
      </div>}
      {step === 3 && <div className="space-y-3">
        {format === 'league' && <>
          <div className="space-y-1"><Label>Vuelta</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={legs} onChange={(e) => setLegs(Number(e.target.value))}><option value={1}>Solo ida</option><option value={2}>Ida y vuelta</option></select></div>
          <Label>Premios / ascensos y descensos</Label>
          <div className="text-xs text-muted">1º ascenso, 2º ascenso indirecto, penúltimo descenso indirecto y último descenso directo. Posiciones negativas: -1 = último, -2 = penúltimo.</div>
          {prizes.map((p, i) => <div key={i} className="flex gap-2 items-center">
            <Input className="h-9 w-16" type="number" value={p.position} onChange={(e) => setPrizes(prizes.map((x, j) => j === i ? { ...x, position: Number(e.target.value) } : x))} />
            <Input className="h-9" placeholder="Deportivo" value={p.sporting} onChange={(e) => setPrizes(prizes.map((x, j) => j === i ? { ...x, sporting: e.target.value } : x))} />
            <Input className="h-9" placeholder="Económico" value={p.economic} onChange={(e) => setPrizes(prizes.map((x, j) => j === i ? { ...x, economic: e.target.value } : x))} />
          </div>)}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPrizes([...prizes, { position: prizes.length + 1, sporting: '', economic: '' }])}>+ Premio</Button>
            <div className="space-y-1"><Label>Descenso directo (desde)</Label><Input className="h-9 w-20" type="number" value={directTo} onChange={(e) => setDirectTo(e.target.value)} /></div>
            <div className="space-y-1"><Label>Indirecto (desde)</Label><Input className="h-9 w-20" type="number" value={indirectTo} onChange={(e) => setIndirectTo(e.target.value)} /></div>
          </div>
        </>}
        {format === 'knockout' && <div className="space-y-1"><Label>Equipos</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={knockoutTeams} onChange={(e) => setKnockoutTeams(Number(e.target.value))}><option value={2}>2</option><option value={4}>4</option><option value={8}>8</option><option value={16}>16</option></select></div>}
        {format === 'league_knockout' && <div className="space-y-1"><Label>Clasificados</Label><Input type="number" value={qualifiers} onChange={(e) => setQualifiers(e.target.value)} /></div>}
        <div className="flex flex-wrap gap-2"><Button className="flex-1" onClick={() => setStep(4)}>Continuar</Button><Button variant="ghost" onClick={() => setStep(2)}>Atrás</Button><Button variant="outline" onClick={() => setStep(4)}>Omitir</Button></div>
      </div>}
      {step === 4 && <div className="space-y-3">
        <div className="text-sm">Resumen: <b>{name}</b> · {(seasons ?? []).find((s: any) => s.id === seasonId)?.name ?? ''} · {(divisions ?? []).find((d: any) => d.id === divisionSel)?.name ?? 'Sin división'} · {FORMAT_LABELS[format]} · {status === 'planned' ? 'Futura' : status === 'in_progress' ? 'En curso' : 'Finalizada'}{rivals.some((r) => r.trim()) ? ` · Rivales: ${rivals.filter((r) => r.trim()).join(', ')}` : ''}{directTo ? ` · ${directTo} descensos` : ''}</div>
        {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message}</div>}
        <div className="flex flex-col gap-2">{!divisionSel && <div className="text-sm text-warning">Elige una división para crear la competencia.</div>}<div className="flex gap-2"><Button className="flex-1" disabled={create.isPending || !divisionSel} onClick={() => create.mutate()}>{create.isPending ? 'Creando...' : 'Crear competencia'}</Button><Button variant="ghost" onClick={() => setStep(3)}>Atrás</Button></div></div>
      </div>}
    </div>
  );
}