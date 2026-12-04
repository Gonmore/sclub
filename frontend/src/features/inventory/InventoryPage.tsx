import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { PackagePlus, Trash2, RefreshCw, Gift, SlidersHorizontal } from 'lucide-react';
import { inventoryApi } from '@/api/endpoints/inventory';
import { staffApi } from '@/api/endpoints/staff';
import { athletesApi } from '@/api/endpoints/athletes';
import { useCtxStore } from '@/stores/context.store';

type Action = 'lot' | 'writeoff' | 'loan' | 'permanent' | 'adjust';
const ACTIONS: { key: Action; label: string; icon: typeof PackagePlus }[] = [
  { key: 'lot', label: 'Ingreso lote', icon: PackagePlus },
  { key: 'writeoff', label: 'Baja', icon: Trash2 },
  { key: 'loan', label: 'Préstamo', icon: RefreshCw },
  { key: 'permanent', label: 'Entrega', icon: Gift },
  { key: 'adjust', label: 'Ajuste', icon: SlidersHorizontal },
];

function today(): string { return new Date().toISOString().slice(0, 10); }

export function InventoryPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState('0');
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);

  const catsQ = useQuery({ queryKey: ['inv-cats', clubId], queryFn: () => inventoryApi.categories(clubId!), enabled: !!clubId });
  const itemsQ = useQuery({ queryKey: ['inv-items', clubId], queryFn: () => inventoryApi.items(clubId!), enabled: !!clubId });
  const movQ = useQuery({ queryKey: ['inv-mov', clubId], queryFn: () => inventoryApi.movements(clubId!), enabled: !!clubId });
  const loansQ = useQuery({ queryKey: ['inv-loans', clubId], queryFn: () => inventoryApi.loans(clubId!), enabled: !!clubId });

  const createItem = useMutation({ mutationFn: (body: any) => inventoryApi.createItem(clubId!, body), onSuccess: () => { setSku(''); setName(''); setQty('0'); qc.invalidateQueries({ queryKey: ['inv-items', clubId] }); } });
  const catId = catsQ.data?.[0]?.id;

  function closeModal() { setOpenItem(null); setAction(null); }
  function onDone() {
    closeModal();
    qc.invalidateQueries({ queryKey: ['inv-items', clubId] });
    qc.invalidateQueries({ queryKey: ['inv-mov', clubId] });
    qc.invalidateQueries({ queryKey: ['inv-loans', clubId] });
  }

  return (
    <div>
      <PageHeader title="Inventario" description="Activos, material e indumentaria · operaciones y movimientos" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-3">
            {itemsQ.isLoading && <div className="text-muted">Cargando...</div>}
            {itemsQ.error && <ErrorState message={(itemsQ.error as any)?.message} onRetry={() => itemsQ.refetch()} />}
            {itemsQ.data?.length === 0 && <EmptyState title="Sin ítems" description="Crea una categoría y el primer ítem." />}
            {itemsQ.data?.map((i) => (
              <Card key={i.id}><CardContent className="p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium truncate">{i.name} <span className="text-muted font-normal">({i.sku})</span></div>
                  <div className="text-xs text-muted truncate">Disp. {i.qtyAvailable} · Prestado {i.qtyOnLoan}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {i.isLowStock && <Badge className="bg-warning text-white">Bajo stock</Badge>}
                  <Badge>{i.kind}</Badge>
                  <button className="text-primary hover:opacity-80" aria-label="Acciones" onClick={() => { setOpenItem(i.id); setAction(null); }}><RefreshCw className="h-5 w-5" /></button>
                </div>
              </CardContent></Card>
            ))}

            {loansQ.data && loansQ.data.length > 0 && (
              <Card><CardContent className="p-4 space-y-2">
                <h3 className="font-semibold">Préstamos</h3>
                {loansQ.data.filter((l: any) => l.status === 'open' || l.status === 'partially_returned').map((l: any) => <LoanRow key={l.id} clubId={clubId} loan={l} items={itemsQ.data ?? []} onDone={() => { loansQ.refetch(); itemsQ.refetch(); movQ.refetch(); }} />)}
              </CardContent></Card>
            )}

            <Card><CardContent className="p-4">
              <h3 className="font-semibold mb-2">Movimientos</h3>
              {movQ.data?.slice(0, 20).map((m: any) => <div key={m.id} className="text-sm flex justify-between border-b border-border py-1"><span>{m.type}</span><span>{m.quantity} · {m.createdAt?.slice(0, 10)}</span></div>)}
              {movQ.data?.length === 0 && <div className="text-sm text-muted">Sin movimientos</div>}
            </CardContent></Card>
          </div>

          <div className="space-y-4">
            <Card><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">Categoría</h3>
              <CategoryForm clubId={clubId} onDone={() => catsQ.refetch()} />
            </CardContent></Card>
            <Card><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">Nuevo ítem (alta)</h3>
              <div className="space-y-1"><Label>SKU</Label><Input value={sku} onChange={(e) => setSku(e.target.value)} /></div>
              <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="space-y-1"><Label>Cantidad inicial</Label><Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
              {createItem.error && <div className="text-sm text-danger">{(createItem.error as any)?.data?.error?.message ?? 'Error'}</div>}
              <Button className="w-full" disabled={createItem.isPending || !sku || !name || !catId}
                onClick={() => createItem.mutate({ categoryId: catId, sku, name, kind: 'asset', initialQuantity: Number(qty) })}>
                {createItem.isPending ? 'Creando...' : 'Crear ítem'}
              </Button>
              {!catId && <div className="text-xs text-muted">Crea una categoría primero.</div>}
            </CardContent></Card>
          </div>
        </div>
      )}

      <Dialog open={!!openItem} onOpenChange={(o) => { if (!o) closeModal(); }}>
        <DialogContent>
          <DialogHeader title="Acciones del ítem" />
          {!action ? (
            <div className="grid grid-cols-2 gap-2">
              {ACTIONS.map((a) => (
                <Button key={a.key} variant="outline" className="justify-start" onClick={() => setAction(a.key)}>
                  <a.icon className="mr-2 h-4 w-4" />{a.label}
                </Button>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <button className="text-xs text-primary hover:opacity-80" onClick={() => setAction(null)}>← Volver a acciones</button>
              <ActionPanel clubId={clubId!} itemId={openItem!} action={action} onDone={onDone} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActionPanel({ clubId, itemId, action, onDone }: { clubId: string; itemId: string; action: Action; onDone: () => void }) {
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');
  const [recipientType, setRecipientType] = useState('other');
  const [recipient, setRecipient] = useState<{ id?: string; name?: string }>({});
  const [dueOn, setDueOn] = useState(today());
  const [direction, setDirection] = useState('in');
  const mut = useMutation({
    mutationFn: () => {
      const q = Number(quantity);
      if (action === 'lot') return inventoryApi.lotIn(clubId, itemId, { quantity: q, unitCost: unitCost || undefined, receivedOn: today() });
      if (action === 'writeoff') return inventoryApi.writeOff(clubId, itemId, { quantity: q, reason });
      if (action === 'loan') return inventoryApi.loan(clubId, itemId, { quantity: q, recipient: { type: recipientType, id: recipient.id, name: recipient.name }, dueOn: dueOn || undefined });
      if (action === 'permanent') return inventoryApi.permanent(clubId, itemId, { quantity: q, recipient: { type: recipientType, id: recipient.id, name: recipient.name }, reason: reason || undefined });
      return inventoryApi.adjust(clubId, itemId, { direction, quantity: q, reason });
    },
    onSuccess: onDone,
  });
  const needsRecipient = action === 'loan' || action === 'permanent';
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium capitalize">{ACTIONS.find((a) => a.key === action)?.label}</div>
      <div className="flex gap-2 items-end flex-wrap">
        <div className="space-y-1"><Label>Cantidad</Label><Input className="h-9 w-24" type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
        {action === 'lot' && <div className="space-y-1"><Label>Precio unitario</Label><Input className="h-9 w-32" type="number" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="0.00" /></div>}
        {action === 'adjust' && <div className="space-y-1"><Label>Dirección</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value={direction} onChange={(e) => setDirection(e.target.value)}><option value="in">Entrada</option><option value="out">Salida</option></select></div>}
        {needsRecipient && <div className="space-y-1"><Label>Destinatario</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value={recipientType} onChange={(e) => { setRecipientType(e.target.value); setRecipient({}); }}><option value="other">Otro</option><option value="athlete">Atleta</option><option value="staff">Staff</option></select></div>}
      </div>
      {needsRecipient && recipientType !== 'other' && (
        <RecipientPicker clubId={clubId} type={recipientType} value={recipient} onChange={setRecipient} />
      )}
      {needsRecipient && recipientType === 'other' && <div className="space-y-1"><Label>Nombre destinatario</Label><Input className="h-9" value={recipient.name ?? ''} onChange={(e) => setRecipient({ name: e.target.value })} /></div>}
      {action === 'loan' && <div className="space-y-1"><Label>Vence</Label><Input className="h-9" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></div>}
      {(action === 'writeoff' || action === 'permanent' || action === 'adjust') && <div className="space-y-1"><Label>Motivo</Label><Input className="h-9" value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message ?? 'Error'}</div>}
      <div className="flex gap-2"><Button size="sm" disabled={mut.isPending} onClick={() => mut.mutate()}>Confirmar</Button><Button size="sm" variant="ghost" onClick={onDone}>Cancelar</Button></div>
    </div>
  );
}

function RecipientPicker({ clubId, type, value, onChange }: { clubId: string; type: string; value: { id?: string; name?: string }; onChange: (v: { id?: string; name?: string }) => void }) {
  const [text, setText] = useState(value.name ?? '');
  const [open, setOpen] = useState(false);
  const staffQ = useQuery({ queryKey: ['picker-staff', clubId], queryFn: () => staffApi.list(clubId), enabled: type === 'staff' });
  const athQ = useQuery({ queryKey: ['picker-athletes', clubId], queryFn: () => athletesApi.list(clubId), enabled: type === 'athlete' });

  const options = useMemo(() => {
    const t = text.trim().toLowerCase();
    const src = type === 'staff'
      ? (staffQ.data ?? []).map((s: any) => ({ id: s.id, name: `${s.firstName} ${s.lastName}` }))
      : (athQ.data ?? []).map((a: any) => ({ id: a.id, name: `${a.firstName} ${a.lastName}` }));
    return t ? src.filter((o) => o.name.toLowerCase().includes(t)).slice(0, 8) : src.slice(0, 8);
  }, [type, text, staffQ.data, athQ.data]);

  return (
    <div className="space-y-1 relative">
      <Label>{type === 'staff' ? 'Buscar staff' : 'Buscar atleta'}</Label>
      <Input className="h-9" value={text} placeholder="Escribe las primeras letras..." onFocus={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); onChange({}); }} />
      {open && options.length > 0 && (
        <div className="absolute z-10 mt-0.5 w-full max-h-52 overflow-y-auto rounded-sm border border-border bg-white shadow">
          {options.map((o) => (
            <button key={o.id} type="button" className="block w-full text-left px-2 py-1.5 text-sm hover:bg-muted"
              onClick={() => { setText(o.name); onChange({ id: o.id, name: o.name }); setOpen(false); }}>
              {o.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function dueStatus(dueOn?: string | null): { label: string; cls: string } {
  if (!dueOn) return { label: 'Sin fecha', cls: 'border-border text-muted' };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(dueOn + 'T00:00:00');
  const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) return { label: `Venció ${dueOn}`, cls: 'border-danger text-danger' };
  if (diffDays === 0) return { label: `Vence hoy`, cls: 'border-warning text-warning' };
  return { label: `Vence ${dueOn}`, cls: 'border-success text-success' };
}

function LoanRow({ clubId, loan, items, onDone }: { clubId: string; loan: any; items: any[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const itemName = items.find((i) => i.id === loan.itemId)?.name ?? loan.itemId.slice(0, 6);
  const pending = loan.quantity - (loan.quantityReturned ?? 0) - (loan.quantityLost ?? 0);
  const due = dueStatus(loan.dueOn);
  return (
    <div className="flex items-center gap-2 text-sm border-b border-border py-1.5">
      <span className="flex-1 min-w-0 truncate">{itemName} · {loan.quantity} <span className="text-muted">(pend. {pending})</span></span>
      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${due.cls}`}>{due.label}</span>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Devolver</Button>
      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false); }}>
        <DialogContent>
          <DialogHeader title="Devolver préstamo" />
          <ReturnPanel clubId={clubId} loan={loan} pending={pending} onDone={() => { setOpen(false); onDone(); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReturnPanel({ clubId, loan, pending, onDone }: { clubId: string; loan: any; pending: number; onDone: () => void }) {
  const [r, setR] = useState(String(pending));
  const [l, setL] = useState('0');
  const [note, setNote] = useState('');
  const mut = useMutation({ mutationFn: () => inventoryApi.returnLoan(clubId, loan.id, { quantityReturned: Number(r), quantityLost: Number(l), note: note || undefined }), onSuccess: onDone });
  return (
    <div className="space-y-3">
      <div className="text-sm text-muted">Pendiente por devolver: <span className="font-medium text-foreground">{pending}</span></div>
      <div className="flex gap-2 items-end">
        <div className="space-y-1"><Label>Devolver</Label><Input className="h-9 w-24" type="number" value={r} onChange={(e) => setR(e.target.value)} /></div>
        <div className="space-y-1"><Label>Perdido</Label><Input className="h-9 w-24" type="number" value={l} onChange={(e) => setL(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label>Nota</Label><Input className="h-9" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message ?? 'Error'}</div>}
      <div className="flex gap-2"><Button size="sm" disabled={mut.isPending} onClick={() => mut.mutate()}>Confirmar</Button><Button size="sm" variant="ghost" onClick={onDone}>Cancelar</Button></div>
    </div>
  );
}

function CategoryForm({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('asset');
  const create = useMutation({ mutationFn: (body: any) => inventoryApi.createCategory(clubId, body), onSuccess: () => { setName(''); onDone(); } });
  return (
    <div className="space-y-2">
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Tipo</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="asset">Activo</option><option value="training_material">Material</option><option value="apparel">Indumentaria</option>
        </select>
      </div>
      {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message ?? 'Error'}</div>}
      <Button className="w-full" size="sm" disabled={create.isPending || !name} onClick={() => create.mutate({ name, kind })}>Crear categoría</Button>
    </div>
  );
}