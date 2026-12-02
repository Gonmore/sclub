import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { historyApi } from '@/api/endpoints/history';
import { useCtxStore } from '@/stores/context.store';

export function MatchSheetPage() {
  const { id } = useParams();
  const clubId = useCtxStore((s) => s.clubId);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['sheet', clubId, id], queryFn: () => historyApi.sheet(clubId!, id!), enabled: !!clubId && !!id });
  const addEvent = useMutation({
    mutationFn: () => {
      const eventTypeId = q.data?.discipline?.eventTypes?.[0]?.id;
      const minute = Number(prompt('Minuto') || '0');
      const teamSide = prompt('Lado (own/opponent)') === 'opponent' ? 'opponent' : 'own';
      return historyApi.addEvent(clubId!, id!, { id: crypto.randomUUID(), eventTypeId, period: '1H', minute, teamSide });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sheet', clubId, id] }),
  });

  return (
    <div>
      <PageHeader title="Hojilla de partido" description="Convocatoria, eventos y estadísticas" />
      {!q.data && !q.isLoading && <EmptyState title="Sin datos" description="Selecciona un partido." />}
      {q.data && (
        <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
          <Card><CardContent className="p-4">
            <h3 className="font-semibold mb-2">Convocatoria ({q.data.callups.length})</h3>
            {q.data.callups.map((c) => <div key={c.id} className="text-sm flex justify-between border-b border-border py-1"><span>{c.athleteId.slice(0, 8)}</span><Badge>#{c.jerseyNumber ?? '-'}</Badge></div>)}
            {q.data.callups.length === 0 && <div className="text-sm text-muted">Sin convocados.</div>}
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <h3 className="font-semibold mb-2">Eventos</h3>
            {q.data.events.map((e) => <div key={e.id} className="text-sm flex justify-between border-b border-border py-1"><span>{e.minute}' {e.teamSide}</span><span>{e.period}</span></div>)}
            {q.data.events.length === 0 && <div className="text-sm text-muted">Sin eventos.</div>}
            <Button size="sm" className="mt-3" disabled={!q.data.discipline?.eventTypes?.length} onClick={() => addEvent.mutate()}>Agregar evento</Button>
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}