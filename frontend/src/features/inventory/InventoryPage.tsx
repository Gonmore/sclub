import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { inventoryApi } from '@/api/endpoints/inventory';
import { useCtxStore } from '@/stores/context.store';

type Action = 'lot' | 'writeoff' | 'loan' | 'permanent' | 'adjust';

export function InventoryPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState('0');
  const [sel, setSel] = useState<{ id: string; action: Action } | null>(null);

  const catsQ = useQuery({ queryKey: ['inv-cats', clubId], queryFn: () => inventoryApi.categories(clubId!), enabled: !!clubId });
  const itemsQ = useQuery({ queryKey: ['inv-items', clubId], queryFn: () => inventoryApi.items(clubId!), enabled: !!clubId });
  const movQ = useQuery({ queryKey: ['inv-mov', clubId], queryFn: () => inventoryApi.movements(clubId!), enabled: !!clubId });
  const loansQ = useQuery({ queryKey: ['inv-loans', clubId], queryFn: () => inventoryApi.loans(clubId!), enabled: !!clubId });

  const createItem = useMutation({ mutationFn: (body: any) => inventoryApi.createItem(clubId!, body), onSuccess: () => { setSku(''); setName(''); setQty('0'); qc.invalidateQueries({ queryKey: ['inv-items', clubId] }); } });
  const catId = catsQ.data?.[0]?.id;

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
              <Card key={i.id}><CardContent className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div><div className="font-semibold">{i.name} <span className="text-muted font-normal">({i.sku})</span></div>
                    <div className="text-sm text-muted">Disponible {i.qtyAvailable} · Prestado {i.qtyOnLoan}</div></div>
                  <div className="flex gap-2">{i.isLowStock && <Badge className="bg-warning text-white">Bajo stock</Badge>}<Badge>{i.kind}</Badge></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setSel({ id: i.id, action: 'lot' })}>Ingreso lote</Button>
                  <Button size="sm" variant="outline" onClick={() => setSel({ id: i.id, action: 'writeoff' })}>Baja</Button>
                  <Button size="sm" variant="outline" onClick={() => setSel({ id: i.id, action: 'loan' })}>Préstamo</Button>
                  <Button size="sm" variant="outline" onClick={() => setSel({ id: i.id, action: 'permanent' })}>Entrega</Button>
                  <Button size="sm" variant="outline" onClick={() => setSel({ id: i.id, action: 'adjust' })}>Ajuste</Button>
                </div>
                {sel?.id === i.id && <ActionPanel clubId={clubId} itemId={i.id} action={sel.action} onDone={() => { setSel(null); qc.invalidateQueries({ queryKey: ['inv-items', clubId] }); qc.invalidateQueries({ queryKey: ['inv-mov', clubId] }); qc.invalidateQueries({ queryKey: ['inv-loans', clubId] }); }} />}
              </CardContent></Card>
            ))}

            {loansQ.data && loansQ.data.length > 0 && (
              <Card><CardContent className="p-4 space-y-2">
                <h3 className="font-semibold">Préstamos</h3>
                {loansQ.data.filter((l: any) => l.status === 'open' || l.status === 'partially_returned').map((l: any) => <LoanRow key={l.id} clubId={clubId} loan={l} onDone={() => { loansQ.refetch(); itemsQ.refetch(); movQ.refetch(); }} />)}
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
    </div>
  );
}

function ActionPanel({ clubId, itemId, action, onDone }: { clubId: string; itemId: string; action: Action; onDone: () => void }) {
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [recipientType, setRecipientType] = useState('other');
  const [recipientId, setRecipientId] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [direction, setDirection] = useState('in');
  const mut = useMutation({
    mutationFn: () => {
      const q = Number(quantity);
      if (action === 'lot') return inventoryApi.lotIn(clubId, itemId, { quantity: q, receivedOn: new Date().toISOString().slice(0, 10) });
      if (action === 'writeoff') return inventoryApi.writeOff(clubId, itemId, { quantity: q, reason });
      if (action === 'loan') return inventoryApi.loan(clubId, itemId, { quantity: q, recipient: { type: recipientType, id: recipientId || undefined }, dueOn: dueOn || undefined });
      if (action === 'permanent') return inventoryApi.permanent(clubId, itemId, { quantity: q, recipient: { type: recipientType, id: recipientId || undefined }, reason: reason || undefined });
      return inventoryApi.adjust(clubId, itemId, { direction, quantity: q, reason });
    },
    onSuccess: onDone,
  });
  const needsRecipient = action === 'loan' || action === 'permanent';
  return (
    <div className="rounded-sm border border-border p-3 space-y-2 bg-slate-50">
      <div className="text-sm font-medium capitalize">{action === 'writeoff' ? 'Baja' : action === 'lot' ? 'Ingreso de lote' : action}</div>
      <div className="flex gap-2 items-end">
        <div className="space-y-1"><Label>Cantidad</Label><Input className="h-9 w-24" type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
        {action === 'adjust' && <div className="space-y-1"><Label>Dirección</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value={direction} onChange={(e) => setDirection(e.target.value)}><option value="in">Entrada</option><option value="out">Salida</option></select></div>}
        {needsRecipient && <div className="space-y-1"><Label>Destinatario</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value={recipientType} onChange={(e) => setRecipientType(e.target.value)}><option value="other">Otro</option><option value="athlete">Atleta</option><option value="staff">Staff</option></select></div>}
      </div>
      {needsRecipient && recipientType !== 'other' && <div className="space-y-1"><Label>ID destinatario</Label><Input className="h-9" value={recipientId} onChange={(e) => setRecipientId(e.target.value)} /></div>}
      {action === 'loan' && <div className="space-y-1"><Label>Vence</Label><Input className="h-9" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></div>}
      {(action === 'writeoff' || action === 'permanent' || action === 'adjust') && <div className="space-y-1"><Label>Motivo</Label><Input className="h-9" value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message ?? 'Error'}</div>}
      <div className="flex gap-2"><Button size="sm" disabled={mut.isPending} onClick={() => mut.mutate()}>Confirmar</Button><Button size="sm" variant="ghost" onClick={onDone}>Cancelar</Button></div>
    </div>
  );
}

function LoanRow({ clubId, loan, onDone }: { clubId: string; loan: any; onDone: () => void }) {
  const [r, setR] = useState('1');
  const [l, setL] = useState('0');
  const mut = useMutation({ mutationFn: () => inventoryApi.returnLoan(clubId, loan.id, { quantityReturned: Number(r), quantityLost: Number(l) }), onSuccess: onDone });
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="flex-1">Ítem {loan.itemId.slice(0, 6)} · {loan.quantity} · vence {loan.dueOn ?? '-'}</span>
      <Input className="h-8 w-14" type="number" value={r} onChange={(e) => setR(e.target.value)} />
      <Input className="h-8 w-14" type="number" value={l} onChange={(e) => setL(e.target.value)} />
      <Button size="sm" disabled={mut.isPending} onClick={() => mut.mutate()}>Devolver</Button>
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