import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { staffApi } from '@/api/endpoints/staff';
import { useCtxStore } from '@/stores/context.store';

export function StaffPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const q = useQuery({ queryKey: ['staff', clubId], queryFn: () => staffApi.list(clubId!), enabled: !!clubId });
  const create = useMutation({
    mutationFn: (body: any) => staffApi.create(clubId!, body),
    onSuccess: () => { setFirstName(''); setLastName(''); setEmail(''); qc.invalidateQueries({ queryKey: ['staff', clubId] }); },
  });

  return (
    <div>
      <PageHeader title="Personal" description="Staff del club seleccionado" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            {q.isLoading && <div className="text-muted">Cargando...</div>}
            {q.error && <ErrorState message={(q.error as any)?.message} onRetry={() => q.refetch()} />}
            {q.data?.length === 0 && <EmptyState title="Sin personal" description="Agrega el primer miembro del staff." />}
            {q.data?.map((s) => (
              <Card key={s.id}><CardContent className="p-4 flex items-center justify-between">
                <div><div className="font-semibold">{s.firstName} {s.lastName}</div><div className="text-sm text-muted">{s.email}</div></div>
                <div className="flex gap-1">{s.isClubAdmin && <Badge>Admin</Badge>}<Badge>{s.status}</Badge></div>
              </CardContent></Card>
            ))}
          </div>
          <Card><CardContent className="p-4 space-y-3">
            <h3 className="font-semibold">Agregar staff</h3>
            <div className="space-y-1"><Label>Nombre</Label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Apellido</Label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Email</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message ?? 'Error'}</div>}
            <Button className="w-full" disabled={create.isPending || !firstName || !lastName || !email}
              onClick={() => create.mutate({ firstName, lastName, email, assignments: [] })}>
              {create.isPending ? 'Agregando...' : 'Agregar'}
            </Button>
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}