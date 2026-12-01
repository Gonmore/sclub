export type Pair = [string, string];

export function roundRobin(teamIds: string[]): Pair[][] {
  const list: (string | null)[] = [...teamIds];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds: Pair[][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: Pair[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

export function doubleRoundRobin(teamIds: string[]): Pair[][] {
  const first = roundRobin(teamIds);
  const second = first.map((round) => round.map(([h, a]) => [a, h] as Pair));
  return [...first, ...second];
}

export type StandingRow = {
  teamId: string;
  played: number; won: number; drawn: number; lost: number;
  gf: number; ga: number; gd: number; points: number; form: string[];
};

export type StandingMatch = {
  homeTeamId: string; awayTeamId: string; homeScore: number; awayScore: number; status: string;
};

export function computeStandings(
  teamIds: string[],
  matches: StandingMatch[],
  cfg: { pointsWin: number; pointsDraw: number; pointsLoss: number; tiebreakers: string[] },
): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const id of teamIds) rows.set(id, { teamId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0, form: [] });
  const finished = matches.filter((m) => m.status === 'finished').sort((a, b) => 0);
  for (const m of finished) {
    const h = rows.get(m.homeTeamId); const a = rows.get(m.awayTeamId);
    if (!h || !a) continue;
    h.played++; a.played++;
    h.gf += m.homeScore; h.ga += m.awayScore;
    a.gf += m.awayScore; a.ga += m.homeScore;
    if (m.homeScore > m.awayScore) { h.won++; h.points += cfg.pointsWin; a.lost++; a.points += cfg.pointsLoss; h.form.push('W'); a.form.push('L'); }
    else if (m.homeScore < m.awayScore) { a.won++; a.points += cfg.pointsWin; h.lost++; h.points += cfg.pointsLoss; a.form.push('W'); h.form.push('L'); }
    else { h.drawn++; a.drawn++; h.points += cfg.pointsDraw; a.points += cfg.pointsDraw; h.form.push('D'); a.form.push('D'); }
  }
  const out = [...rows.values()];
  for (const r of out) r.gd = r.gf - r.ga;
  const tb = cfg.tiebreakers;
  out.sort((x, y) => {
    for (const key of tb) {
      if (key === 'points' && x.points !== y.points) return y.points - x.points;
      if (key === 'goal_diff' && x.gd !== y.gd) return y.gd - x.gd;
      if (key === 'goals_for' && x.gf !== y.gf) return y.gf - x.gf;
    }
    return x.teamId.localeCompare(y.teamId);
  });
  if (tb.includes('head_to_head')) {
    const groups: StandingRow[][] = [];
    for (const r of out) {
      const last = groups[groups.length - 1];
      const key = (x: StandingRow) => `${x.points}|${x.gd}|${x.gf}`;
      if (last && key(last[0]) === key(r)) last.push(r);
      else groups.push([r]);
    }
    const h2h = new Map<string, number>();
    for (const g of groups) {
      if (g.length < 2) continue;
      const ids = new Set(g.map((r) => r.teamId));
      const mini = new Map<string, number>(g.map((r) => [r.teamId, 0]));
      for (const m of finished) {
        if (!ids.has(m.homeTeamId) || !ids.has(m.awayTeamId)) continue;
        if (m.homeScore > m.awayScore) mini.set(m.homeTeamId, (mini.get(m.homeTeamId) ?? 0) + cfg.pointsWin);
        else if (m.awayScore > m.homeScore) mini.set(m.awayTeamId, (mini.get(m.awayTeamId) ?? 0) + cfg.pointsWin);
        else { mini.set(m.homeTeamId, (mini.get(m.homeTeamId) ?? 0) + cfg.pointsDraw); mini.set(m.awayTeamId, (mini.get(m.awayTeamId) ?? 0) + cfg.pointsDraw); }
      }
      g.sort((a, b) => (mini.get(b.teamId) ?? 0) - (mini.get(a.teamId) ?? 0));
    }
    let idx = 0;
    for (const g of groups) { for (const r of g) out[idx++] = r; }
  }
  return out;
}

export type BracketMatch = {
  id: string; roundLabel?: string | null; tieKey?: string | null; leg?: number | null;
  homeTeamId: string; awayTeamId: string;
  homeScore?: number | null; awayScore?: number | null; homePenalties?: number | null; awayPenalties?: number | null; status: string;
};

export function bracketRounds(matches: BracketMatch[]): { round: string; matches: BracketMatch[]; winners: string[] }[] {
  const groups = new Map<string, BracketMatch[]>();
  for (const m of matches) {
    const key = m.tieKey ?? m.roundLabel ?? 'R';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(m);
  }
  const out: { round: string; matches: BracketMatch[]; winners: string[] }[] = [];
  for (const [round, ms] of groups) {
    const winners: string[] = [];
    if (ms.length > 1 && ms.every((m) => m.tieKey)) {
      const agg = new Map<string, number>();
      const pen = new Map<string, number>();
      for (const m of ms) {
        if (m.status !== 'finished') continue;
        agg.set(m.homeTeamId, (agg.get(m.homeTeamId) ?? 0) + (m.homeScore ?? 0));
        agg.set(m.awayTeamId, (agg.get(m.awayTeamId) ?? 0) + (m.awayScore ?? 0));
        pen.set(m.homeTeamId, (pen.get(m.homeTeamId) ?? 0) + (m.homePenalties ?? 0));
        pen.set(m.awayTeamId, (pen.get(m.awayTeamId) ?? 0) + (m.awayPenalties ?? 0));
      }
      const ids = [...agg.keys()];
      ids.sort((a, b) => (agg.get(b) ?? 0) - (agg.get(a) ?? 0) || (pen.get(b) ?? 0) - (pen.get(a) ?? 0));
      if (ids.length) winners.push(ids[0]);
    } else {
      for (const m of ms) {
        if (m.status !== 'finished') continue;
        if ((m.homeScore ?? 0) > (m.awayScore ?? 0)) winners.push(m.homeTeamId);
        else if ((m.awayScore ?? 0) > (m.homeScore ?? 0)) winners.push(m.awayTeamId);
        else if ((m.homePenalties ?? 0) > (m.awayPenalties ?? 0)) winners.push(m.homeTeamId);
        else if ((m.awayPenalties ?? 0) > (m.homePenalties ?? 0)) winners.push(m.awayTeamId);
      }
    }
    out.push({ round, matches: ms, winners });
  }
  return out;
}