import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { attendanceApi } from '@/api/endpoints/attendance';

export function RequestsPanel({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['attendance-requests', clubId], queryFn: () => attendanceApi.requests(clubId) });
  const approve = useMutation({ mutationFn: (id: string) => attendanceApi.approve(clubId, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance-requests', clubId] }) });
  const reject = useMutation({ mutationFn: ({ id, note }: { id: string; note: string }) => attendanceApi.reject(clubId, id, note), onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance-requests', clubId] }) });

  return (
    <div className="space-y-3">
      {q.data?.length === 0 && <div className="text-sm text-muted">Sin solicitudes.</div>}
      {q.data?.map((r: any) => (
        <Card key={r.id}><CardContent className="p-4 flex items-center justify-between gap-3">
          <div><div className="font-semibold">{r.requestedDate}</div><div className="text-sm text-muted">{r.reason}</div></div>
          <div className="flex items-center gap-2">
            <Badge>{r.status}</Badge>
            {r.status === 'pending' && <>
              <Button size="sm" onClick={() => approve.mutate(r.id)}>Aprobar</Button>
              <Button size="sm" variant="danger" onClick={() => { const note = prompt('Motivo del rechazo'); if (note) reject.mutate({ id: r.id, note }); }}>Rechazar</Button>
            </>}
          </div>
        </CardContent></Card>
      ))}
    </div>
  );
}