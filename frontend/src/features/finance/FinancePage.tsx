import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { financeApi } from '@/api/endpoints/finance';
import { useCtxStore } from '@/stores/context.store';

const TABS = [
  { k: 'dashboard', label: 'Balance' },
  { k: 'charges', label: 'Cobros' },
  { k: 'plans', label: 'Planes' },
  { k: 'exceptions', label: 'Excepciones' },
  { k: 'salaries', label: 'Sueldos' },
  { k: 'transactions', label: 'Movimientos' },
  { k: 'sponsorships', label: 'Auspicios' },
  { k: 'transfers', label: 'Transferencias' },
];

export function FinancePage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const [tab, setTab] = useState('dashboard');
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [planName, setPlanName] = useState('');
  const [planAmount, setPlanAmount] = useState('200.00');
  const [excType, setExcType] = useState('scholarship');
  const [excValue, setExcValue] = useState('50');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txDir, setTxDir] = useState('income');
  const [sponsor, setSponsor] = useState('');
  const [sponsorAmount, setSponsorAmount] = useState('');
  const [payTarget, setPayTarget] = useState<{ id: string; kind: 'charge' | 'salary' } | null>(null);
  const [trAthlete, setTrAthlete] = useState('');
  const [trDir, setTrDir] = useState('in');
  const [trAmount, setTrAmount] = useState('');
  const [trClub, setTrClub] = useState('');
  const trQ = useQuery({ queryKey: ['fin-transfers', clubId], queryFn: () => financeApi.transfers(clubId!), enabled: !!clubId });
  const createTr = useMutation({ mutationFn: () => financeApi.createTransfer(clubId!, { athleteId: trAthlete, direction: trDir, counterpartyClub: trClub, amount: trAmount, transferDate: new Date().toISOString().slice(0, 10) }), onSuccess: () => { setTrAthlete(''); setTrClub(''); setTrAmount(''); trQ.refetch(); dashQ.refetch(); } });

  const dashQ = useQuery({ queryKey: ['fin-dash', clubId], queryFn: () => financeApi.dashboard(clubId!), enabled: !!clubId });
  const chargesQ = useQuery({ queryKey: ['fin-charges', clubId, period, divisionId], queryFn: () => financeApi.charges(clubId!, period, divisionId ?? undefined), enabled: !!clubId });
  const plansQ = useQuery({ queryKey: ['fin-plans', clubId], queryFn: () => financeApi.feePlans(clubId!), enabled: !!clubId });
  const excQ = useQuery({ queryKey: ['fin-exc', clubId], queryFn: () => financeApi.exceptions(clubId!), enabled: !!clubId });
  const salQ = useQuery({ queryKey: ['fin-sal', clubId], queryFn: () => financeApi.salaryPayables(clubId!), enabled: !!clubId });
  const txQ = useQuery({ queryKey: ['fin-tx', clubId], queryFn: () => financeApi.transactions(clubId!), enabled: !!clubId });
  const spQ = useQuery({ queryKey: ['fin-sp', clubId], queryFn: () => financeApi.sponsorships(clubId!), enabled: !!clubId });

  const gen = useMutation({ mutationFn: () => financeApi.generateCharges(clubId!, period), onSuccess: () => { chargesQ.refetch(); dashQ.refetch(); } });
  const genSal = useMutation({ mutationFn: () => financeApi.generateSalary(clubId!, period), onSuccess: () => { salQ.refetch(); dashQ.refetch(); } });
  const pay = useMutation({ mutationFn: ({ id, amount }: any) => financeApi.pay(clubId!, id, { amount, method: 'cash', paidAt: new Date().toISOString() }), onSuccess: () => { chargesQ.refetch(); dashQ.refetch(); txQ.refetch(); } });
  const createPlan = useMutation({ mutationFn: () => financeApi.createFeePlan(clubId!, { divisionId, name: planName, amount: planAmount, dueDay: 5, validFrom: '2020-01-01' }), onSuccess: () => { setPlanName(''); plansQ.refetch(); } });
  const createExc = useMutation({ mutationFn: () => financeApi.createException(clubId!, { athleteId: '', type: excType, scholarshipPercent: excType === 'scholarship' ? excValue : undefined, reason: 'excepción', validFrom: '2020-01-01' }), onSuccess: () => excQ.refetch() });
  const paySal = useMutation({ mutationFn: ({ id, amount }: any) => financeApi.paySalary(clubId!, id, { amount, method: 'cash', paidAt: new Date().toISOString() }), onSuccess: () => { salQ.refetch(); dashQ.refetch(); } });
  const createTx = useMutation({ mutationFn: () => financeApi.createTransaction(clubId!, { direction: txDir, categoryCode: txDir === 'income' ? 'other_income' : 'other_expense', amount: txAmount, occurredOn: new Date().toISOString().slice(0, 10), description: txDesc }), onSuccess: () => { setTxDesc(''); setTxAmount(''); txQ.refetch(); dashQ.refetch(); } });
  const createSp = useMutation({ mutationFn: () => financeApi.createSponsorship(clubId!, { sponsorName: sponsor, amount: sponsorAmount, recurrence: 'monthly', startsOn: new Date().toISOString().slice(0, 10) }), onSuccess: () => { setSponsor(''); setSponsorAmount(''); spQ.refetch(); } });

  return (
    <div>
      <PageHeader title="Finanzas" description="Mensualidades, sueldos, movimientos y balance" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {TABS.map((t) => <Button key={t.k} size="sm" variant={tab === t.k ? 'default' : 'outline'} onClick={() => setTab(t.k)}>{t.label}</Button>)}
          </div>

          {tab === 'dashboard' && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[{ k: 'income', label: 'Ingresos' }, { k: 'expense', label: 'Egresos' }, { k: 'net', label: 'Balance neto' }, { k: 'receivablesPending', label: 'Por cobrar' }].map((c) => (
                <Card key={c.k}><CardContent className="p-5"><div className="text-sm text-muted">{c.label}</div>
                  <div className={`text-2xl font-display mt-1 ${c.k === 'net' && Number(dashQ.data?.net) < 0 ? 'text-danger' : ''}`}>{dashQ.data?.[c.k] ?? '0.00'}</div></CardContent></Card>
              ))}
            </div>
          )}

          {tab === 'charges' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {chargesQ.data?.data.map((c) => (
                  <Card key={c.id}><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div><div className="font-semibold">{c.athleteName ?? c.athleteId.slice(0, 8)}{c.divisionName ? <span className="text-muted font-normal"> · {c.divisionName}</span> : null}</div><div className="text-sm text-muted">Vence {c.dueDate} · {c.amountDue} {c.discountAmount && Number(c.discountAmount) > 0 ? `(desc. ${c.discountAmount})` : ''}</div></div>
                    <div className="flex items-center gap-2"><Badge>{c.status}</Badge>
                      {(c.status === 'pending' || c.status === 'partial') && <Button size="sm" onClick={() => setPayTarget({ id: c.id, kind: 'charge' })}>Pagar</Button>}
                    </div>
                  </CardContent></Card>
                ))}
                {chargesQ.data?.data.length === 0 && <EmptyState title="Sin cobros" description="Genera los cobros del periodo." />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Generar cobros</h3>
                <div className="space-y-1"><Label>Periodo</Label><Input value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
                {gen.data && <div className="text-sm text-muted">Creados {gen.data.created} · becados {gen.data.waived} · existentes {gen.data.skippedExisting}</div>}
                <Button className="w-full" disabled={gen.isPending} onClick={() => gen.mutate()}>Generar cobros del mes</Button>
              </CardContent></Card>
            </div>
          )}

          {tab === 'plans' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {plansQ.data?.map((p) => <Card key={p.id}><CardContent className="p-4"><div className="font-semibold">{p.name}</div><div className="text-sm text-muted">{p.amount} {p.currency} · vence día {p.dueDay}</div></CardContent></Card>)}
                {plansQ.data?.length === 0 && <EmptyState title="Sin planes" />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Nuevo plan</h3>
                <div className="space-y-1"><Label>Nombre</Label><Input value={planName} onChange={(e) => setPlanName(e.target.value)} /></div>
                <div className="space-y-1"><Label>Monto</Label><Input value={planAmount} onChange={(e) => setPlanAmount(e.target.value)} /></div>
                {createPlan.error && <div className="text-sm text-danger">{(createPlan.error as any)?.data?.error?.message}</div>}
                <Button className="w-full" disabled={!planName || !divisionId} onClick={() => createPlan.mutate()}>Crear plan</Button>
              </CardContent></Card>
            </div>
          )}

          {tab === 'exceptions' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {excQ.data?.map((e) => <Card key={e.id}><CardContent className="p-4"><div className="font-semibold capitalize">{e.type}</div><div className="text-sm text-muted">{e.scholarshipPercent ?? e.exemptFee ? `${e.scholarshipPercent ?? ''}${e.exemptFee ? ' exento' : '%'}` : ''} · {e.reason}</div></CardContent></Card>)}
                {excQ.data?.length === 0 && <EmptyState title="Sin excepciones" />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Nueva excepción</h3>
                <div className="space-y-1"><Label>Tipo</Label>
                  <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={excType} onChange={(e) => setExcType(e.target.value)}>
                    <option value="scholarship">Becado</option><option value="salary">Sueldo</option><option value="mixed">Mixto</option>
                  </select>
                </div>
                {excType === 'scholarship' && <div className="space-y-1"><Label>% Beca</Label><Input value={excValue} onChange={(e) => setExcValue(e.target.value)} /></div>}
                {createExc.error && <div className="text-sm text-danger">{(createExc.error as any)?.data?.error?.message}</div>}
                <Button className="w-full" onClick={() => createExc.mutate()}>Crear</Button>
              </CardContent></Card>
            </div>
          )}

          {tab === 'salaries' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {salQ.data?.map((p) => (
                  <Card key={p.id}><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div><div className="font-semibold">{p.period}</div><div className="text-sm text-muted">{p.amountDue} · vence {p.dueDate}</div></div>
                    <div className="flex items-center gap-2"><Badge>{p.status}</Badge>
                      {(p.status === 'pending' || p.status === 'partial') && <Button size="sm" onClick={() => setPayTarget({ id: p.id, kind: 'salary' })}>Pagar</Button>}
                    </div>
                  </CardContent></Card>
                ))}
                {salQ.data?.length === 0 && <EmptyState title="Sin sueldos" description="Genera payables del periodo." />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Generar sueldos del mes</h3>
                <div className="space-y-1"><Label>Periodo</Label><Input value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
                {genSal.data && <div className="text-sm text-muted">Creados {genSal.data.created}</div>}
                <Button className="w-full" disabled={genSal.isPending} onClick={() => genSal.mutate()}>Generar payables</Button>
                <div className="text-xs text-muted">Los contratos de sueldo se crean por atleta/staff con su día de pago.</div>
              </CardContent></Card>
            </div>
          )}

          {tab === 'transactions' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {txQ.data?.map((t) => <Card key={t.id}><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div><div className="font-semibold">{t.description}</div><div className="text-sm text-muted">{t.occurredOn} · {t.sourceType}</div></div>
                  <Badge className={t.direction === 'income' ? 'bg-success text-white' : 'bg-danger text-white'}>{t.direction === 'income' ? '+' : '-'}{t.amount}</Badge>
                </CardContent></Card>)}
                {txQ.data?.length === 0 && <EmptyState title="Sin movimientos" />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Nuevo movimiento</h3>
                <div className="space-y-1"><Label>Dirección</Label>
                  <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={txDir} onChange={(e) => setTxDir(e.target.value)}><option value="income">Ingreso</option><option value="expense">Egreso</option></select>
                </div>
                <div className="space-y-1"><Label>Descripción</Label><Input value={txDesc} onChange={(e) => setTxDesc(e.target.value)} /></div>
                <div className="space-y-1"><Label>Monto</Label><Input value={txAmount} onChange={(e) => setTxAmount(e.target.value)} /></div>
                {createTx.error && <div className="text-sm text-danger">{(createTx.error as any)?.data?.error?.message}</div>}
                <Button className="w-full" disabled={!txDesc || !txAmount} onClick={() => createTx.mutate()}>Guardar</Button>
              </CardContent></Card>
            </div>
          )}

          {tab === 'sponsorships' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {spQ.data?.map((s) => <Card key={s.id}><CardContent className="p-4"><div className="font-semibold">{s.sponsorName}</div><div className="text-sm text-muted">{s.amount} {s.currency} · {s.recurrence}</div></CardContent></Card>)}
                {spQ.data?.length === 0 && <EmptyState title="Sin auspicios" />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Nuevo auspicio</h3>
                <div className="space-y-1"><Label>Patrocinador</Label><Input value={sponsor} onChange={(e) => setSponsor(e.target.value)} /></div>
                <div className="space-y-1"><Label>Monto por cuota</Label><Input value={sponsorAmount} onChange={(e) => setSponsorAmount(e.target.value)} /></div>
                {createSp.error && <div className="text-sm text-danger">{(createSp.error as any)?.data?.error?.message}</div>}
                <Button className="w-full" disabled={!sponsor || !sponsorAmount} onClick={() => createSp.mutate()}>Crear</Button>
              </CardContent></Card>
            </div>
          )}
        {tab === 'transfers' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {trQ.data?.map((t: any) => <Card key={t.id}><CardContent className="p-4 flex items-center justify-between"><div><div className="font-semibold">{t.counterpartyClub}</div><div className="text-sm text-muted">{t.transferDate} · {t.direction}</div></div><Badge className={t.direction === 'in' ? 'bg-success text-white' : 'bg-danger text-white'}>{t.amount}</Badge></CardContent></Card>)}
                {trQ.data?.length === 0 && <EmptyState title="Sin transferencias" />}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Transferencia</h3>
                <div className="space-y-1"><Label>Dirección</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={trDir} onChange={(e) => setTrDir(e.target.value)}><option value="in">Compra (in)</option><option value="out">Venta (out)</option></select></div>
                <div className="space-y-1"><Label>Club</Label><Input value={trClub} onChange={(e) => setTrClub(e.target.value)} /></div>
                <div className="space-y-1"><Label>Monto</Label><Input value={trAmount} onChange={(e) => setTrAmount(e.target.value)} /></div>
                {createTr.error && <div className="text-sm text-danger">{(createTr.error as any)?.data?.error?.message}</div>}
                <Button className="w-full" disabled={createTr.isPending || !trClub || !trAmount} onClick={() => createTr.mutate()}>Registrar</Button>
              </CardContent></Card>
            </div>
          )}
        </>
      )}
      <Dialog open={!!payTarget} onOpenChange={(o) => { if (!o) setPayTarget(null); }}>
        <DialogContent>
          <DialogHeader title="Registrar pago" />
          {payTarget && <PayForm clubId={clubId!} target={payTarget} onDone={() => { setPayTarget(null); qc.invalidateQueries(); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PayForm({ clubId, target, onDone }: { clubId: string; target: { id: string; kind: 'charge' | 'salary' }; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const mut = useMutation({
    mutationFn: () => target.kind === 'charge' ? financeApi.pay(clubId, target.id, { amount, method: 'cash', paidAt: new Date().toISOString() }) : financeApi.paySalary(clubId, target.id, { amount, method: 'cash', paidAt: new Date().toISOString() }),
    onSuccess: onDone,
  });
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Monto</Label><Input value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message}</div>}
      <Button className="w-full" disabled={mut.isPending || !amount} onClick={() => mut.mutate()}>{mut.isPending ? 'Guardando...' : 'Confirmar'}</Button>
    </div>
  );
}