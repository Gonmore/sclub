import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { medicalApi } from '@/api/endpoints/medical';
import { useCtxStore } from '@/stores/context.store';

export function MedicalPage() {
  const { aid } = useParams();
  const clubId = useCtxStore((s) => s.clubId);
  const s = useQuery({ queryKey: ['med-summary', clubId, aid], queryFn: () => medicalApi.summary(clubId!, aid!), enabled: !!clubId && !!aid });
  const p = useQuery({ queryKey: ['med-profile', clubId, aid], queryFn: () => medicalApi.profile(clubId!, aid!), enabled: !!clubId && !!aid });
  const inj = useQuery({ queryKey: ['med-inj', clubId, aid], queryFn: () => medicalApi.injuries(clubId!, aid!), enabled: !!clubId && !!aid });

  return (
    <div>
      <PageHeader title="Historia clínica" description="Disponibilidad, perfil y lesiones" />
      {!s.data && !s.isLoading && <EmptyState title="Sin atleta" description="Indica un atleta." />}
      {s.data && (
        <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
          <Card><CardContent className="p-4 space-y-2">
            <h3 className="font-semibold">Disponibilidad</h3>
            <Badge className={s.data.availability === 'available' ? 'bg-success text-white' : 'bg-warning text-white'}>{s.data.availability}</Badge>
            <div className="text-sm text-muted">Lesiones activas {s.data.activeInjuries} · rehab {s.data.rehabInjuries}</div>
            <h3 className="font-semibold pt-3">Perfil</h3>
            <div className="text-sm">Grupo {p.data?.bloodType ?? '-'} · Alergias {p.data?.allergies ?? '-'}</div>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <h3 className="font-semibold mb-2">Lesiones</h3>
            {inj.data?.map((i) => <div key={i.id} className="text-sm flex justify-between border-b border-border py-1"><span>{i.bodyPart} · {i.injuryType}</span><Badge>{i.status}</Badge></div>)}
            {inj.data?.length === 0 && <div className="text-sm text-muted">Sin lesiones.</div>}
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}