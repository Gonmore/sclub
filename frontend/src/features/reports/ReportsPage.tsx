import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { reportsApi } from '@/api/endpoints/reports';
import { useCtxStore } from '@/stores/context.store';

const HISTORY_KINDS = [
  { k: 'scorers', label: 'Goleadores' },
  { k: 'assists', label: 'Asistencias' },
  { k: 'minutes', label: 'Minutos' },
  { k: 'cards', label: 'Tarjetas' },
  { k: 'staff', label: 'Partidos dirigidos' },
  { k: 'injuries', label: 'Lesiones' },
  { k: 'availability', label: 'Disponibilidad' },
  { k: 'health', label: 'Salud (última medición)' },
  { k: 'performance', label: 'Rendimiento físico' },
];

export function ReportsPage() {
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const tabsQ = useQuery({ queryKey: ['report-tabs', clubId], queryFn: () => reportsApi.tabs(clubId!), enabled: !!clubId });
  const [tab, setTab] = useState('base');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kind, setKind] = useState('scorers');
  const [groupBy, setGroupBy] = useState('');

  const params: Record<string, string | undefined> = { divisionId: divisionId ?? undefined, from: from || undefined, to: to || undefined };
  const dataQ = useQuery({
    queryKey: ['report', clubId, tab, divisionId, from, to, kind, groupBy],
    queryFn: () => tab === 'attendance' ? reportsApi.attendance(clubId!, params)
      : tab === 'finance' ? reportsApi.finance(clubId!, { from: from || undefined, to: to || undefined, groupBy: groupBy || undefined })
      : tab === 'history' ? reportsApi.history(clubId!, { kind, divisionId: divisionId ?? undefined, from: from || undefined, to: to || undefined })
      : reportsApi.base(clubId!, tab, params),
    enabled: !!clubId,
  });

  const csvUrl = tab === 'attendance' ? reportsApi.attendanceCsvUrl(clubId!, params)
    : tab === 'finance' ? reportsApi.financeCsvUrl(clubId!, { from: from || undefined, to: to || undefined, groupBy: groupBy || undefined })
    : tab === 'history' ? reportsApi.historyCsvUrl(clubId!, { kind, divisionId: divisionId ?? undefined, from: from || undefined, to: to || undefined })
    : reportsApi.csvUrl(clubId!, tab, params);

  return (
    <div>
      <PageHeader title="Reportes" description="Base + pestañas por módulo" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(tabsQ.data ?? []).map((t) => (
              <Button key={t.key} size="sm" variant={tab === t.key ? 'default' : 'outline'} onClick={() => setTab(t.key)}>{t.label}</Button>
            ))}
            <a href={csvUrl} className="ml-auto"><Button size="sm" variant="outline">Exportar CSV</Button></a>
          </div>

          {(tab === 'history' || tab === 'finance' || tab === 'attendance') && (
            <Card><CardContent className="p-3 flex flex-wrap items-end gap-2">
              {tab === 'history' && <div className="space-y-1"><Label>Reporte</Label>
                <select className="h-10 rounded-sm border border-border bg-white px-2" value={kind} onChange={(e) => setKind(e.target.value)}>
                  {HISTORY_KINDS.map((h) => <option key={h.k} value={h.k}>{h.label}</option>)}
                </select>
              </div>}
              {tab === 'finance' && <div className="space-y-1"><Label>Agrupar</Label>
                <select className="h-10 rounded-sm border border-border bg-white px-2" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                  <option value="">Movimientos</option><option value="category">Por categoría</option>
                </select>
              </div>}
              <div className="space-y-1"><Label>Desde</Label><Input className="w-40" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="space-y-1"><Label>Hasta</Label><Input className="w-40" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </CardContent></Card>
          )}

          <Card><CardContent className="p-4 overflow-auto">
            {dataQ.data && (
              <table className="w-full text-sm">
                <thead><tr>{dataQ.data.headers.map((h) => <th key={h} className="text-left border-b border-border py-2 pr-4">{h}</th>)}{tab === 'history' && <th className="text-left border-b border-border py-2 pr-4">Detalle</th>}</tr></thead>
                <tbody>{dataQ.data.rows.map((r, i) => {
                  const athleteId = typeof r[r.length - 1] === 'string' && /^[0-9a-f-]{36}$/i.test(String(r[r.length-1])) ? String(r[r.length-1]) : null;
                  const cells = athleteId ? r.slice(0, -1) : r;
                  return <tr key={i}>{cells.map((c, j) => <td key={j} className="border-b border-border py-2 pr-4">{String(c ?? '')}</td>)}{tab === 'history' && <td className="border-b border-border py-2 pr-4">{athleteId ? <Link className="text-primary underline" to={`/health-progress?athleteId=${athleteId}&tab=health`}>Ver detalle</Link> : '-'}</td>}</tr>;
                })}</tbody>
              </table>
            )}
            {dataQ.data && dataQ.data.rows.length === 0 && <div className="text-sm text-muted py-6 text-center">Sin datos</div>}
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}