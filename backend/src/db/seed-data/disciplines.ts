export type DisciplineSeed = {
  code: string;
  name: string;
  periods: { code: string; label: string; minutes: number | null }[];
  playersOnField: number;
  maxCallups: number;
  maxSubstitutions: number | null;
  tracksMinutes: boolean;
  positions: { code: string; name: string; line: string }[];
  eventTypes: { code: string; name: string; statKey: string; relatedRole?: string; removesPlayer?: boolean }[];
  formations: { name: string; slots: { index: number; positionCode: string; x: number; y: number }[] }[];
};

const footballFormation = (positions: string[]) =>
  positions.map((positionCode, index) => ({ index, positionCode, x: 50, y: 10 + index * (80 / Math.max(positions.length - 1, 1)) }));

export const DISCIPLINE_CATALOG: DisciplineSeed[] = [
  {
    code: 'football',
    name: 'Fútbol',
    periods: [{ code: '1H', label: 'Primer tiempo', minutes: 45 }, { code: '2H', label: 'Segundo tiempo', minutes: 45 }],
    playersOnField: 11,
    maxCallups: 20,
    maxSubstitutions: 5,
    tracksMinutes: true,
    positions: [
      { code: 'GK', name: 'Arquero', line: 'GK' },
      { code: 'DEF', name: 'Defensor', line: 'DEF' },
      { code: 'MID', name: 'Mediocampista', line: 'MID' },
      { code: 'FWD', name: 'Delantero', line: 'FWD' },
    ],
    eventTypes: [
      { code: 'goal', name: 'Gol', statKey: 'goal' },
      { code: 'own_goal', name: 'Gol en contra', statKey: 'own_goal' },
      { code: 'yellow_card', name: 'Tarjeta amarilla', statKey: 'yellow_card' },
      { code: 'red_card', name: 'Tarjeta roja', statKey: 'red_card', removesPlayer: true },
      { code: 'substitution', name: 'Sustitución', statKey: 'substitution', relatedRole: 'sub_in' },
    ],
    formations: [
      { name: '4-3-3', slots: footballFormation(['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD']) },
      { name: '4-4-2', slots: footballFormation(['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD']) },
    ],
  },
  {
    code: 'futsal',
    name: 'Futsal',
    periods: [{ code: '1H', label: 'Primer tiempo', minutes: 20 }, { code: '2H', label: 'Segundo tiempo', minutes: 20 }],
    playersOnField: 5,
    maxCallups: 10,
    maxSubstitutions: null,
    tracksMinutes: true,
    positions: [
      { code: 'GK', name: 'Arquero', line: 'GK' },
      { code: 'FIX', name: 'Fijo', line: 'DEF' },
      { code: 'ALA', name: 'Ala', line: 'MID' },
      { code: 'PIV', name: 'Pivot', line: 'FWD' },
    ],
    eventTypes: [
      { code: 'goal', name: 'Gol', statKey: 'goal' },
      { code: 'yellow_card', name: 'Tarjeta amarilla', statKey: 'yellow_card' },
      { code: 'red_card', name: 'Tarjeta roja', statKey: 'red_card', removesPlayer: true },
      { code: 'substitution', name: 'Sustitución', statKey: 'substitution', relatedRole: 'sub_in' },
    ],
    formations: [{ name: '1-2-1', slots: footballFormation(['GK', 'FIX', 'ALA', 'ALA', 'PIV']) }],
  },
  {
    code: 'basketball',
    name: 'Básquet',
    periods: [{ code: '1C', label: 'Primer cuarto', minutes: 10 }, { code: '2C', label: 'Segundo cuarto', minutes: 10 }, { code: '3C', label: 'Tercer cuarto', minutes: 10 }, { code: '4C', label: 'Cuarto final', minutes: 10 }],
    playersOnField: 5,
    maxCallups: 12,
    maxSubstitutions: null,
    tracksMinutes: true,
    positions: [
      { code: 'PG', name: 'Base', line: 'MID' },
      { code: 'SG', name: 'Escolta', line: 'MID' },
      { code: 'SF', name: 'Alero', line: 'FWD' },
      { code: 'PF', name: 'Ala pivot', line: 'FWD' },
      { code: 'C', name: 'Pivot', line: 'FWD' },
    ],
    eventTypes: [
      { code: 'point_2', name: 'Canasta 2', statKey: 'point_2' },
      { code: 'point_3', name: 'Canasta 3', statKey: 'point_3' },
      { code: 'rebound', name: 'Rebote', statKey: 'rebound' },
      { code: 'assist', name: 'Asistencia', statKey: 'assist', relatedRole: 'assist' },
      { code: 'substitution', name: 'Sustitución', statKey: 'substitution', relatedRole: 'sub_in' },
    ],
    formations: [{ name: '5x5', slots: footballFormation(['PG', 'SG', 'SF', 'PF', 'C']) }],
  },
  {
    code: 'volleyball',
    name: 'Vóley',
    periods: [{ code: 'S1', label: 'Set 1', minutes: null }, { code: 'S2', label: 'Set 2', minutes: null }, { code: 'S3', label: 'Set 3', minutes: null }],
    playersOnField: 6,
    maxCallups: 12,
    maxSubstitutions: 6,
    tracksMinutes: false,
    positions: [
      { code: 'S', name: 'Armador', line: 'MID' },
      { code: 'OP', name: 'Opuesto', line: 'FWD' },
      { code: 'C', name: 'Central', line: 'MID' },
      { code: 'P', name: 'Punta', line: 'FWD' },
      { code: 'L', name: 'Líbero', line: 'DEF' },
    ],
    eventTypes: [
      { code: 'point', name: 'Punto', statKey: 'point' },
      { code: 'ace', name: 'Ace', statKey: 'ace' },
      { code: 'block', name: 'Bloqueo', statKey: 'block' },
      { code: 'substitution', name: 'Sustitución', statKey: 'substitution', relatedRole: 'sub_in' },
    ],
    formations: [{ name: '6x6', slots: footballFormation(['S', 'OP', 'C', 'C', 'P', 'L']) }],
  },
];