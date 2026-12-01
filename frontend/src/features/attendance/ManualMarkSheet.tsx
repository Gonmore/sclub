import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { attendanceApi } from '@/api/endpoints/attendance';

const STATUSES: { key: string; label: string; color: string }[] = [
  { key: 'present', label: 'P', color: 'bg-success text-white' },
  { key: 'late', label: 'T', color: 'bg-warning text-white' },
  { key: 'absent', label: 'A', color: 'bg-danger text-white' },
  { key: 'justified', label: 'J', color: 'bg-info text-white' },
];

export function ManualMarkSheet({ clubId, sessionId }: { clubId: string; sessionId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['records', clubId, sessionId], queryFn: () => attendanceApi.records(clubId, sessionId) });
  const mut = useMutation({
    mutationFn: ({ athleteId, status }: { athleteId: string; status: string }) => attendanceApi.putRecord(clubId, sessionId, athleteId, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['records', clubId, sessionId] }),
  });
  return (
    <div className="space-y-2">
      {q.data?.map((r: any) => (
        <div key={r.athleteId} className="flex items-center justify-between gap-2 border-b border-border py-1">
          <span className="text-sm">{r.athleteId?.slice(0, 8)} · <b className="capitalize">{r.status}</b></span>
          <div className="flex gap-1">
            {STATUSES.map((s) => (
              <button key={s.key} className={`h-8 w-8 rounded-sm text-xs font-bold ${r.status === s.key ? s.color : 'bg-slate-100 text-slate-600'}`}
                onClick={() => mut.mutate({ athleteId: r.athleteId, status: s.key })}>{s.label}</button>
            ))}
          </div>
        </div>
      ))}
      {q.data?.length === 0 && <div className="text-sm text-muted">Sin atletas elegibles.</div>}
    </div>
  );
}