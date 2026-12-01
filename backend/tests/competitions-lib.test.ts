import { describe, expect, it } from 'vitest';
import { computeStandings, bracketRounds } from '../src/modules/competitions/lib/competitions.js';

describe('competitions lib', () => {
  it('computeStandings con head_to_head no falla y ordena por puntos', () => {
    const rows = computeStandings(
      ['A', 'B'],
      [{ homeTeamId: 'A', awayTeamId: 'B', homeScore: 2, awayScore: 0, status: 'finished' }],
      { pointsWin: 3, pointsDraw: 1, pointsLoss: 0, tiebreakers: ['points', 'goal_diff', 'goals_for', 'head_to_head'] },
    );
    expect(rows[0].teamId).toBe('A');
    expect(rows[0].points).toBe(3);
  });

  it('bracketRounds agrega ida/vuelta por tieKey y resuelve por penales', () => {
    const res = bracketRounds([
      { id: 'm1', tieKey: 'K', leg: 1, roundLabel: 'R1', homeTeamId: 'A', awayTeamId: 'B', homeScore: 2, awayScore: 1, status: 'finished' },
      { id: 'm2', tieKey: 'K', leg: 2, roundLabel: 'R1', homeTeamId: 'B', awayTeamId: 'A', homeScore: 2, awayScore: 1, homePenalties: 3, awayPenalties: 4, status: 'finished' },
    ]);
    expect(res.length).toBe(1);
    expect(res[0].winners).toEqual(['A']);
  });
});