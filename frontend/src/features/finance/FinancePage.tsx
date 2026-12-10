import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Pencil, HandCoins } from 'lucide-react';
import { financeApi } from '@/api/endpoints/finance';
import { uploadFile } from '@/api/endpoints/files';
import { useCtxStore } from '@/stores/context.store';
import { useClubPerms, useMeContext } from '@/hooks/usePermissions';
import { AvatarName } from '@/components/common/AvatarName';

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

const METHOD_LABELS: Record<string, string> = { cash: 'Efectivo', bank_transfer: 'Transferencia', qr: 'QR', card: 'Tarjeta', check: 'Cheque', other: 'Otro' };
const SALARY_KINDS = ['reserve', 'senior'];

export function FinancePage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const perms = useClubPerms(clubId);
  const canRead = perms.can('finance.read') || perms.can('finance.write');
  const canWrite = perms.can('finance.write');
  const me = useMeContext();
  const divisions = me.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId)?.divisions ?? [];
  const [tab, setTab] = useState('dashboard');
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [planName, setPlanName] = useState('');
  const [planAmount, setPlanAmount] = useState('200.00');
  const [planDiv, setPlanDiv] = useState('');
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
  const [dueDiv, setDueDiv] = useState('');
  const [salDiv, setSalDiv] = useState('');
  const [duesPay, setDuesPay] = useState<{ athleteId: string; athleteName: string; monthsOwed: number } | null>(null);
  const [salEdit, setSalEdit] = useState<{ athleteId: string; athleteName: string; hasSalary: boolean; contractId: string | null; amount: string | null; payDay: number | null } | null>(null);
  const [salPay, setSalPay] = useState<{ contractId: string; athleteName: string; amount: string | null } | null>(null);

  const trQ = useQuery({ queryKey: ['fin-transfers', clubId], queryFn: () => financeApi.transfers(clubId!), enabled: !!clubId });
  const createTr = useMutation({ mutationFn: () => financeApi.createTransfer(clubId!, { athleteId: trAthlete, direction: trDir, counterpartyClub: trClub, amount: trAmount, transferDate: new Date().toISOString().slice(0, 10) }), onSuccess: () => { setTrAthlete(''); setTrClub(''); setTrAmount(''); trQ.refetch(); dashQ.refetch(); } });

  const dashQ = useQuery({ queryKey: ['fin-dash', clubId], queryFn: () => financeApi.dashboard(clubId!), enabled: !!clubId });
  const duesSumQ = useQuery({ queryKey: ['fin-dues-sum', clubId, period], queryFn: () => financeApi.duesSummary(clubId!, period), enabled: !!clubId });
  const duesQ = useQuery({ queryKey: ['fin-dues', clubId, dueDiv, period], queryFn: () => financeApi.dues(clubId!, dueDiv, period), enabled: !!clubId && !!dueDiv });
  const plansQ = useQuery({ queryKey: ['fin-plans', clubId], queryFn: () => financeApi.feePlans(clubId!), enabled: !!clubId });
  const excQ = useQuery({ queryKey: ['fin-exc', clubId], queryFn: () => financeApi.exceptions(clubId!), enabled: !!clubId });
  const salQ = useQuery({ queryKey: ['fin-sal', clubId], queryFn: () => financeApi.salaryPayables(clubId!), enabled: !!clubId });
  const salRosterQ = useQuery({ queryKey: ['fin-sal-roster', clubId, salDiv], queryFn: () => financeApi.salaryRoster(clubId!, salDiv), enabled: !!clubId && !!salDiv });
  const txQ = useQuery({ queryKey: ['fin-tx', clubId], queryFn: () => financeApi.transactions(clubId!), enabled: !!clubId });
  const spQ = useQuery({ queryKey: ['fin-sp', clubId], queryFn: () => financeApi.sponsorships(clubId!), enabled: !!clubId });

  const genSal = useMutation({ mutationFn: () => financeApi.generateSalary(clubId!, period), onSuccess: () => { salQ.refetch(); dashQ.refetch(); } });
  const createPlan = useMutation({ mutationFn: () => financeApi.createFeePlan(clubId!, { divisionId: planDiv, name: planName, amount: planAmount, dueDay: 5, validFrom: '2020-01-01' }), onSuccess: () => { setPlanName(''); plansQ.refetch(); } });
  const createExc = useMutation({ mutationFn: () => financeApi.createException(clubId!, { athleteId: '', type: excType, scholarshipPercent: excType === 'scholarship' ? excValue : undefined, reason: 'excepción', validFrom: '2020-01-01' }), onSuccess: () => excQ.refetch() });
  const createTx = useMutation({ mutationFn: () => financeApi.createTransaction(clubId!, { direction: txDir, categoryCode: txDir === 'income' ? 'other_income' : 'other_expense', amount: txAmount, occurredOn: new Date().toISOString().slice(0, 10), description: txDesc }), onSuccess: () => { setTxDesc(''); setTxAmount(''); txQ.refetch(); dashQ.refetch(); } });
  const createSp = useMutation({ mutationFn: () => financeApi.createSponsorship(clubId!, { sponsorName: sponsor, amount: sponsorAmount, recurrence: 'monthly', startsOn: new Date().toISOString().slice(0, 10) }), onSuccess: () => { setSponsor(''); setSponsorAmount(''); spQ.refetch(); } });

  const salaryDivs = useMemo(() => divisions.filter((d: any) => SALARY_KINDS.includes(d.kind)), [divisions]);
  const paidDivs = (duesSumQ.data ?? []) as any[];

  return (
    <div>
      <PageHeader title="Finanzas" description="Mensualidades, sueldos, movimientos y balance" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !canRead && <EmptyState title="Sin permiso" description="No tienes permiso para ver finanzas." />}
      {clubId && canRead && (
        <>
          {!canWrite && <div className="mb-3 text-xs text-muted">Modo lectura: no tienes permiso para editar finanzas.</div>}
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
            <div className="space-y-3">
              <div className="flex items-end gap-2">
                <div className="space-y-1"><Label>Periodo</Label><Input className="w-40" value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
              </div>
              {!dueDiv && paidDivs.map((d: any) => (
                <Card key={d.divisionId} className="cursor-pointer border-2 border-primary hover:bg-muted/40" onClick={() => setDueDiv(d.divisionId)}>
                  <CardContent className="p-4 flex items-center justify-between gap-2">
                    <div><div className="font-semibold">{d.divisionName}</div><div className="text-xs text-muted">{d.totalPlayers} jugadores · {d.paid} al día · {d.withDebt} con deuda</div></div>
                    <div className="text-right"><div className="font-display text-lg">{d.collected} / {d.expected}</div><div className="text-xs text-muted">mes</div></div>
                  </CardContent>
                </Card>
              ))}
              {!dueDiv && paidDivs.length === 0 && <EmptyState title="Sin divisiones de paga" description="Marca una división inferior como de paga en Divisiones." />}
              {dueDiv && (
                <>
                  <button className="text-xs text-primary hover:opacity-80" onClick={() => setDueDiv('')}>← Volver a categorías</button>
                  {(duesQ.data as any[] | undefined)?.map((a: any) => (
                    <Card key={a.athleteId}><CardContent className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0"><div className="font-medium truncate">{a.athleteName}</div><div className="text-xs text-muted truncate">CI {a.documentNumber} · {a.monthsOwed} meses adeudados · {a.amountOwed}</div></div>
                      <button className="text-primary hover:opacity-80" aria-label="Cobrar" disabled={!canWrite} title={!canWrite ? 'Sin permiso de edición' : undefined} onClick={() => setDuesPay({ athleteId: a.athleteId, athleteName: a.athleteName, monthsOwed: a.monthsOwed })}><HandCoins className="h-6 w-6" /></button>
                    </CardContent></Card>
                  ))}
                  {duesQ.data?.length === 0 && <EmptyState title="Sin jugadores" />}
                </>
              )}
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
                <div className="space-y-1"><Label>División</Label>
                  <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={planDiv} onChange={(e) => setPlanDiv(e.target.value)}>
                    <option value="">Selecciona...</option>
                    {divisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1"><Label>Nombre</Label><Input value={planName} onChange={(e) => setPlanName(e.target.value)} /></div>
                <div className="space-y-1"><Label>Monto</Label><Input value={planAmount} onChange={(e) => setPlanAmount(e.target.value)} /></div>
                {createPlan.error && <div className="text-sm text-danger">{(createPlan.error as any)?.data?.error?.message}</div>}
                <Button className="w-full" disabled={!canWrite || !planName || !planDiv} onClick={() => createPlan.mutate()}>Crear plan</Button>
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
                <Button className="w-full" disabled={!canWrite} onClick={() => createExc.mutate()}>Crear</Button>
              </CardContent></Card>
            </div>
          )}

          {tab === 'salaries' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-3">
                {!salDiv && salaryDivs.map((d) => (
                  <Card key={d.id}><CardContent className="p-4 flex items-center justify-between cursor-pointer hover:bg-muted/40" onClick={() => setSalDiv(d.id)}>
                    <div><div className="font-semibold">{d.name}</div><div className="text-xs text-muted">División {d.kind === 'senior' ? 'mayor' : 'reserva'}</div></div>
                    <span className="text-muted">›</span>
                  </CardContent></Card>
                ))}
                {!salDiv && salaryDivs.length === 0 && <EmptyState title="Sin divisiones mayor/reserva" />}
                {salDiv && (
                  <>
                    <button className="text-xs text-primary hover:opacity-80" onClick={() => setSalDiv('')}>← Volver a divisiones</button>
                    {salRosterQ.data?.map((p) => (
                      <Card key={p.athleteId}><CardContent className="p-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AvatarName firstName={p.firstName} lastName={p.lastName} avatarUrl={p.avatarUrl} size={32} />
                          <div className="min-w-0">
                            <div className="font-medium truncate">{p.athleteName}</div>
                            <div className="text-xs text-muted truncate">CI {p.documentNumber}{p.hasSalary ? <span className="ml-1 inline-flex items-center gap-0.5 text-success"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-success text-white text-[10px]">$</span>{p.amount}</span> : null}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {p.hasSalary && <button className="text-primary hover:opacity-80" aria-label="Pagar sueldo" onClick={() => setSalPay({ contractId: p.contractId!, athleteName: p.athleteName, amount: p.amount })}><HandCoins className="h-6 w-6" /></button>}
                          <button className="text-primary hover:opacity-80" aria-label="Editar sueldo" onClick={() => setSalEdit({ athleteId: p.athleteId, athleteName: p.athleteName, hasSalary: p.hasSalary, contractId: p.contractId, amount: p.amount, payDay: p.payDay })}><Pencil className="h-5 w-5" /></button>
                        </div>
                      </CardContent></Card>
                    ))}
                    {salRosterQ.data?.length === 0 && <EmptyState title="Sin jugadores" />}
                  </>
                )}
              </div>
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Generar sueldos del mes</h3>
                <div className="space-y-1"><Label>Periodo</Label><Input value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
                {genSal.data && <div className="text-sm text-muted">Creados {genSal.data.created}</div>}
                <Button className="w-full" disabled={!canWrite || genSal.isPending} onClick={() => genSal.mutate()}>Generar payables</Button>
                {salQ.data && salQ.data.length > 0 && <div className="text-xs text-muted">{salQ.data.length} payables generados.</div>}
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
                <Button className="w-full" disabled={!txDesc || !txAmount || !canWrite} onClick={() => createTx.mutate()}>Guardar</Button>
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
                <Button className="w-full" disabled={!sponsor || !sponsorAmount || !canWrite} onClick={() => createSp.mutate()}>Crear</Button>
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
                <Button className="w-full" disabled={createTr.isPending || !trClub || !trAmount || !canWrite} onClick={() => createTr.mutate()}>Registrar</Button>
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

      <Dialog open={!!duesPay} onOpenChange={(o) => { if (!o) setDuesPay(null); }}>
        <DialogContent>
          <DialogHeader title="Pagar mensualidades" />
          {duesPay && <DuesPayForm clubId={clubId!} data={duesPay} onDone={() => { setDuesPay(null); qc.invalidateQueries(); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!salEdit} onOpenChange={(o) => { if (!o) setSalEdit(null); }}>
        <DialogContent>
          <DialogHeader title="Editar sueldo" />
          {salEdit && <SalaryEditForm clubId={clubId!} data={salEdit} divisionId={salDiv} onDone={() => { setSalEdit(null); qc.invalidateQueries(); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!salPay} onOpenChange={(o) => { if (!o) setSalPay(null); }}>
        <DialogContent>
          <DialogHeader title="Pagar sueldo" />
          {salPay && <SalaryPayForm clubId={clubId!} data={salPay} onDone={() => { setSalPay(null); qc.invalidateQueries(); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MethodField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1"><Label>Método de pago</Label>
      <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="cash">Efectivo</option><option value="bank_transfer">Transferencia</option><option value="qr">QR</option><option value="check">Cheque</option><option value="card">Tarjeta</option><option value="other">Otro</option>
      </select>
    </div>
  );
}

function ReceiptField({ file, setFile, clubId }: { file: File | null; setFile: (f: File | null) => void; clubId: string }) {
  return (
    <div className="space-y-1"><Label>Comprobante (imagen/PDF)</Label>
      <Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      {file && <div className="text-xs text-muted">{file.name}</div>}
    </div>
  );
}

async function resolveAttachment(file: File | null, clubId: string): Promise<string | undefined> {
  if (!file) return undefined;
  return uploadFile(file, { purpose: 'finance_attachment', clubId });
}

function PayForm({ clubId, target, onDone }: { clubId: string; target: { id: string; kind: 'charge' | 'salary' }; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [file, setFile] = useState<File | null>(null);
  const mut = useMutation({
    mutationFn: async () => {
      const attachmentFileId = await resolveAttachment(file, clubId);
      return target.kind === 'charge'
        ? financeApi.pay(clubId, target.id, { amount, method, paidAt: new Date().toISOString(), attachmentFileId })
        : financeApi.paySalary(clubId, target.id, { amount, method, paidAt: new Date().toISOString(), attachmentFileId });
    },
    onSuccess: onDone,
  });
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Monto</Label><Input value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <MethodField value={method} onChange={setMethod} />
      {method !== 'cash' && <ReceiptField file={file} setFile={setFile} clubId={clubId} />}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message}</div>}
      <Button className="w-full" disabled={mut.isPending || !amount} onClick={() => mut.mutate()}>{mut.isPending ? 'Guardando...' : 'Confirmar'}</Button>
    </div>
  );
}

function DuesPayForm({ clubId, data, onDone }: { clubId: string; data: { athleteId: string; athleteName: string; monthsOwed: number }; onDone: () => void }) {
  const [months, setMonths] = useState(String(Math.max(1, data.monthsOwed)));
  const [method, setMethod] = useState('cash');
  const [file, setFile] = useState<File | null>(null);
  const mut = useMutation({
    mutationFn: async () => {
      const attachmentFileId = await resolveAttachment(file, clubId);
      return financeApi.payDues(clubId, data.athleteId, { months: Number(months), method, paidAt: new Date().toISOString(), attachmentFileId });
    },
    onSuccess: onDone,
  });
  return (
    <div className="space-y-3">
      <div className="text-sm text-muted">{data.athleteName} · {data.monthsOwed} meses adeudados</div>
      <div className="space-y-1"><Label>Cuántas mensualidades paga</Label><Input type="number" value={months} onChange={(e) => setMonths(e.target.value)} /></div>
      <div className="text-xs text-muted">Se pagan las más antiguas primero. Puede pagar por adelantado.</div>
      <MethodField value={method} onChange={setMethod} />
      {method !== 'cash' && <ReceiptField file={file} setFile={setFile} clubId={clubId} />}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message}</div>}
      <Button className="w-full" disabled={mut.isPending || !months} onClick={() => mut.mutate()}>{mut.isPending ? 'Guardando...' : 'Confirmar'}</Button>
    </div>
  );
}

function SalaryEditForm({ clubId, data, divisionId, onDone }: { clubId: string; data: { athleteId: string; athleteName: string; hasSalary: boolean; contractId: string | null; amount: string | null; payDay: number | null }; divisionId: string; onDone: () => void }) {
  const [hasSalary, setHasSalary] = useState(data.hasSalary);
  const [amount, setAmount] = useState(data.amount ?? '');
  const [payDay, setPayDay] = useState(String(data.payDay ?? 5));
  const mut = useMutation({
    mutationFn: async () => {
      if (!hasSalary) {
        if (data.contractId) return financeApi.deleteSalaryContract(clubId, data.contractId);
        return;
      }
      if (data.contractId) return financeApi.updateSalaryContract(clubId, data.contractId, { amount, payDay: Number(payDay) });
      return financeApi.createSalaryContract(clubId, { payeeType: 'athlete', athleteId: data.athleteId, divisionId, amount, payDay: Number(payDay), validFrom: '2020-01-01' });
    },
    onSuccess: onDone,
  });
  return (
    <div className="space-y-3">
      <div className="text-sm text-muted">{data.athleteName}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hasSalary} onChange={(e) => setHasSalary(e.target.checked)} /> Tiene sueldo</label>
      {hasSalary && <>
        <div className="space-y-1"><Label>Monto</Label><Input value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="space-y-1"><Label>Día de pago</Label><Input type="number" value={payDay} onChange={(e) => setPayDay(e.target.value)} /></div>
      </>}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message}</div>}
      <Button className="w-full" disabled={mut.isPending || (hasSalary && !amount)} onClick={() => mut.mutate()}>{mut.isPending ? 'Guardando...' : 'Guardar'}</Button>
    </div>
  );
}

function SalaryPayForm({ clubId, data, onDone }: { clubId: string; data: { contractId: string; athleteName: string; amount: string | null }; onDone: () => void }) {
  const year = new Date().getFullYear();
  const MONTH_ABBR = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const payablesQ = useQuery({ queryKey: ['fin-sal-payables', clubId, data.contractId], queryFn: () => financeApi.salaryPayables(clubId, data.contractId) });
  const [selected, setSelected] = useState<string[]>([]);
  const [method, setMethod] = useState('cash');
  const [file, setFile] = useState<File | null>(null);
  const paidMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of payablesQ.data ?? []) m.set(p.period, p.status);
    return m;
  }, [payablesQ.data]);
  const perMonth = data.amount ?? '0';
  const total = (Number(perMonth) * selected.length).toFixed(2);
  const mut = useMutation({
    mutationFn: async () => {
      const attachmentFileId = await resolveAttachment(file, clubId);
      return financeApi.paySalaryContract(clubId, data.contractId, { periods: selected, method, paidAt: new Date().toISOString(), attachmentFileId });
    },
    onSuccess: onDone,
  });
  function toggle(period: string) {
    const status = paidMap.get(period);
    if (status === 'paid' || status === 'waived' || status === 'cancelled') return;
    setSelected((s) => s.includes(period) ? s.filter((x) => x !== period) : [...s, period]);
  }
  return (
    <div className="space-y-3">
      <div className="text-sm text-muted">{data.athleteName} · {perMonth} por mes</div>
      <div className="grid grid-cols-4 gap-1.5">
        {months.map((m) => {
          const status = paidMap.get(m);
          const isPaid = status === 'paid' || status === 'waived' || status === 'cancelled';
          const sel = selected.includes(m);
          return (
            <button key={m} disabled={isPaid} onClick={() => toggle(m)}
              className={'h-9 rounded-sm border text-xs ' + (isPaid ? 'bg-success/20 text-success border-success cursor-not-allowed' : sel ? 'bg-primary text-primary-foreground border-primary' : 'bg-white text-foreground border-border hover:border-primary')}>
              {MONTH_ABBR[Number(m.slice(5)) - 1]}
            </button>
          );
        })}
      </div>
      <div className="text-sm">Total: <span className="font-medium">{total}</span> ({selected.length} meses)</div>
      <MethodField value={method} onChange={setMethod} />
      {method !== 'cash' && <ReceiptField file={file} setFile={setFile} clubId={clubId} />}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message}</div>}
      <Button className="w-full" disabled={mut.isPending || selected.length === 0} onClick={() => mut.mutate()}>{mut.isPending ? 'Guardando...' : 'Confirmar'}</Button>
    </div>
  );
}