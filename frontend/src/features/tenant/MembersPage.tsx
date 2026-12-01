import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useCtxStore } from '@/stores/context.store';

export function MembersPage() {
  const qc = useQueryClient();
  const tenantId = useCtxStore((s) => s.tenantId);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const q = useQuery({ queryKey: ['members', tenantId], queryFn: () => apiFetch<any[]>(`/api/v1/tenants/${tenantId}/members`), enabled: !!tenantId });
  const add = useMutation({
    mutationFn: (body: any) => apiFetch(`/api/v1/tenants/${tenantId}/members`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { setEmail(''); setFullName(''); qc.invalidateQueries({ queryKey: ['members', tenantId] }); },
  });

  return (
    <div>
      <PageHeader title="Miembros del tenant" description="Owners, admins y members" />
      {!tenantId && <EmptyState title="Sin tenant" description="Selecciona un tenant." />}
      {tenantId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            {q.data?.map((m: any) => (
              <Card key={m.id}><CardContent className="p-4 flex items-center justify-between">
                <div><div className="font-semibold">{m.fullName}</div><div className="text-sm text-muted">{m.email}</div></div>
                <Badge>{m.role}</Badge>
              </CardContent></Card>
            ))}
            {q.data?.length === 0 && <EmptyState title="Sin miembros" />}
          </div>
          <Card><CardContent className="p-4 space-y-3">
            <h3 className="font-semibold">Agregar miembro</h3>
            <div className="space-y-1"><Label>Nombre</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Email</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            {add.error && <div className="text-sm text-danger">{(add.error as any)?.data?.error?.message ?? 'Error'}</div>}
            <Button className="w-full" disabled={add.isPending || !fullName || !email}
              onClick={() => add.mutate({ fullName, email, role: 'member' })}>
              {add.isPending ? 'Agregando...' : 'Agregar'}
            </Button>
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}