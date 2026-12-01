import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { athletesApi } from '@/api/endpoints/athletes';
import { useCtxStore } from '@/stores/context.store';
import { useMeContext } from '@/hooks/usePermissions';

export function RosterPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const setCtx = useCtxStore((s) => s.set);
  const me = useMeContext();
  const divisions = me.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId)?.divisions ?? [];
  const [step, setStep] = useState(1);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [doc, setDoc] = useState('');
  const [birth, setBirth] = useState('2012-05-01');
  const [sex, setSex] = useState('male');
  const [guardian, setGuardian] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [jersey, setJersey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({ queryKey: ['athletes', clubId, divisionId], queryFn: () => athletesApi.list(clubId!, { divisionId: divisionId ?? undefined }), enabled: !!clubId });
  const lookup = useMutation({
    mutationFn: () => athletesApi.lookup(clubId!, { documentNumber: doc, documentType: 'CI' }),
    onSuccess: (r) => {
      if (r.exists && r.athleteId && divisionId && !r.inThisClub) {
        athletesApi.addToRoster(clubId!, r.athleteId, { divisionId, joinedOn: new Date().toISOString().slice(0, 10), jerseyNumber: jersey ? Number(jersey) : undefined })
          .then(() => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); setStep(1); setDoc(''); })
          .catch((e: any) => setError(e?.data?.error?.message ?? 'Error'));
      } else if (r.exists) { setError(r.inThisClub ? 'Ya está en este club' : 'Atleta existente'); }
      else { setStep(2); setError(null); }
    },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });
  const create = useMutation({
    mutationFn: (body: any) => athletesApi.create(clubId!, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); setStep(1); setFirstName(''); setLastName(''); setDoc(''); setGuardian(''); setGuardianPhone(''); },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });

  return (
    <div>
      <PageHeader title="Plantilla" description="Asistente de alta en 3 pasos" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !divisionId && (
        <Card className="mb-4"><CardContent className="p-4 flex items-center gap-3">
          <Label>División:</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value="" onChange={(e) => setCtx({ divisionId: e.target.value })}>
            <option value="">Selecciona una división...</option>
            {divisions.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.branch})</option>)}
          </select>
          {divisions.length === 0 && <span className="text-sm text-muted">Crea divisiones en Clubes.</span>}
        </CardContent></Card>
      )}
      {clubId && divisionId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-3">
            {q.isLoading && <div className="text-muted">Cargando...</div>}
            {q.error && <ErrorState message={(q.error as any)?.message} onRetry={() => q.refetch()} />}
            {q.data?.length === 0 && <EmptyState title="Sin atletas" description="Agrega el primer atleta." />}
            {q.data?.map((a) => (
              <Card key={a.id}><CardContent className="p-4 flex items-center justify-between">
                <div><div className="font-semibold">{a.firstName} {a.lastName}</div><div className="text-sm text-muted">CI {a.documentNumber} · {a.birthDate}</div></div>
                <div className="flex gap-2 items-center"><Badge>#{a.rosterEntry?.jerseyNumber ?? '-'}</Badge><Badge>{a.age} años</Badge></div>
              </CardContent></Card>
            ))}
          </div>

          <Card><CardContent className="p-4 space-y-3">
            <div className="flex gap-2 text-sm">
              {[1, 2, 3].map((s) => <span key={s} className={step === s ? 'font-bold text-primary' : 'text-muted'}>Paso {s}</span>)}
            </div>
            {error && <div className="text-sm text-danger">{error}</div>}

            {step === 1 && (
              <div className="space-y-3">
                <div className="space-y-1"><Label>Documento</Label><Input value={doc} onChange={(e) => setDoc(e.target.value)} /></div>
                <div className="space-y-1"><Label>Nombre</Label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
                <div className="space-y-1"><Label>Apellido</Label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
                <div className="space-y-1"><Label>Nacimiento</Label><Input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></div>
                <div className="space-y-1"><Label>Sexo</Label>
                  <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={sex} onChange={(e) => setSex(e.target.value)}>
                    <option value="male">Masculino</option><option value="female">Femenino</option>
                  </select>
                </div>
                <Button className="w-full" disabled={!doc} onClick={() => lookup.mutate()}>Buscar por documento</Button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <div className="text-sm text-muted">Datos del tutor (obligatorio para menores de 18)</div>
                <div className="space-y-1"><Label>Nombre del tutor</Label><Input value={guardian} onChange={(e) => setGuardian(e.target.value)} /></div>
                <div className="space-y-1"><Label>Teléfono</Label><Input value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} /></div>
                <Button className="w-full" disabled={!guardian || !guardianPhone} onClick={() => setStep(3)}>Continuar</Button>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <div className="space-y-1"><Label>Dorsal</Label><Input value={jersey} onChange={(e) => setJersey(e.target.value)} /></div>
                <Button className="w-full" disabled={create.isPending}
                  onClick={() => create.mutate({
                    firstName, lastName, documentType: 'CI', documentNumber: doc, birthDate: birth, sex,
                    guardians: guardian ? [{ fullName: guardian, relationship: 'tutor', phone: guardianPhone, isPrimary: true }] : [],
                    roster: { divisionId, joinedOn: new Date().toISOString().slice(0, 10), jerseyNumber: jersey ? Number(jersey) : undefined },
                  })}>
                  {create.isPending ? 'Guardando...' : 'Inscribir atleta'}
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => setStep(2)}>Atrás</Button>
              </div>
            )}
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}