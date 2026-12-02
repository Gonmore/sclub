import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { reportsApi } from '@/api/endpoints/reports';
import { useCtxStore } from '@/stores/context.store';

export function ReportsPage() {
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const tabsQ = useQuery({ queryKey: ['report-tabs', clubId], queryFn: () => reportsApi.tabs(clubId!), enabled: !!clubId });
  const [tab, setTab] = useState('base');
  const dataQ = useQuery({ queryKey: ['report', clubId, tab, divisionId], queryFn: () => tab === 'attendance' ? reportsApi.attendance(clubId!, { divisionId: divisionId ?? undefined }) : tab === 'finance' ? reportsApi.finance(clubId!) : tab === 'history' ? reportsApi.history(clubId!) : reportsApi.base(clubId!, tab, { divisionId: divisionId ?? undefined }), enabled: !!clubId });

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
            <a href={tab === 'attendance' ? reportsApi.attendanceCsvUrl(clubId) : tab === 'finance' ? reportsApi.financeCsvUrl(clubId) : tab === 'history' ? reportsApi.historyCsvUrl(clubId) : reportsApi.csvUrl(clubId, tab)} className="ml-auto"><Button size="sm" variant="outline">Exportar CSV</Button></a>
          </div>
          <Card><CardContent className="p-4 overflow-auto">
            {dataQ.data && (
              <table className="w-full text-sm">
                <thead><tr>{dataQ.data.headers.map((h) => <th key={h} className="text-left border-b border-border py-2 pr-4">{h}</th>)}</tr></thead>
                <tbody>{dataQ.data.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-border py-2 pr-4">{c}</td>)}</tr>)}</tbody>
              </table>
            )}
            {dataQ.data && dataQ.data.rows.length === 0 && <div className="text-sm text-muted py-6 text-center">Sin datos</div>}
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}