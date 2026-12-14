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
import { PackagePlus, Trash2, RefreshCw, Gift, SlidersHorizontal, Wrench, Package, Dumbbell, Shirt, Boxes } from 'lucide-react';
import { inventoryApi } from '@/api/endpoints/inventory';
import { staffApi } from '@/api/endpoints/staff';
import { athletesApi } from '@/api/endpoints/athletes';
import { useCtxStore } from '@/stores/context.store';
import { useClubPerms, useMeContext } from '@/hooks/usePermissions';

type Action = 'lot' | 'writeoff' | 'loan' | 'permanent' | 'adjust' | 'maintenance';
const ACTIONS: { key: Action; label: string; icon: typeof PackagePlus }[] = [
  { key: 'lot', label: 'Ingreso lote', icon: PackagePlus },
  { key: 'writeoff', label: 'Baja', icon: Trash2 },
  { key: 'loan', label: 'Préstamo', icon: RefreshCw },
  { key: 'permanent', label: 'Entrega', icon: Gift },
  { key: 'adjust', label: 'Ajuste', icon: SlidersHorizontal },
  { key: 'maintenance', label: 'Mantenimiento', icon: Wrench },
];

function today(): string { return new Date().toISOString().slice(0, 10); }

const MOVE_LABELS: Record<string, string> = {
  initial: 'Inicial',
  lot_in: 'Ingreso lote',
  write_off: 'Baja',
  loan_out: 'Préstamo',
  loan_return: 'Devolución',
  loan_lost: 'Pérdida',
  permanent_out: 'Entrega',
  adjustment_in: 'Ajuste entrada',
  adjustment_out: 'Ajuste salida',
};

export function InventoryPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const perms = useClubPerms(clubId);
  const canRead = perms.can('inventory.read') || perms.can('inventory.write');
  const canWrite = perms.can('inventory.write');
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [tab, setTab] = useState<'inventory' | 'loans' | 'movements'>('inventory');
  const [groupFilter, setGroupFilter] = useState<string | null>(null);

  const me = useMeContext();
  const club = me.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId);
  const clubColor = club?.primaryColor || '#0ea5e9';

  const GROUPS = [
    { key: 'material', label: 'Material', icon: Package },
    { key: 'gym', label: 'Gym', icon: Dumbbell },
    { key: 'indumentaria', label: 'Indumentaria', icon: Shirt },
    { key: 'otros', label: 'Otros', icon: Boxes },
  ];

  function groupOf(item: any, categories: any[]): string {
    const cat = categories.find((c) => c.id === item.categoryId);
    const text = `${cat?.name ?? ''} ${item.name ?? ''}`.toLowerCase();
    if (/(gym|pesa|pesas|mancuerna|barra|fitness|muscul)/.test(text)) return 'gym';
    if (item.kind === 'apparel' || /(indumentaria|uniforme|camiseta|short|media|apparel)/.test(text)) return 'indumentaria';
    if (item.kind === 'training_material' || /(material|cono|balon|pelota|valla|escalera|aro|entrenamiento)/.test(text)) return 'material';
    return 'otros';
  }

  const catsQ = useQuery({ queryKey: ['inv-cats', clubId], queryFn: () => inventoryApi.categories(clubId!), enabled: !!clubId });
  const itemsQ = useQuery({ queryKey: ['inv-items', clubId], queryFn: () => inventoryApi.items(clubId!), enabled: !!clubId });
  const movQ = useQuery({ queryKey: ['inv-mov', clubId], queryFn: () => inventoryApi.movements(clubId!), enabled: !!clubId });
  const loansQ = useQuery({ queryKey: ['inv-loans', clubId], queryFn: () => inventoryApi.loans(clubId!), enabled: !!clubId });

  const filteredItems = (itemsQ.data ?? []).filter((i: any) => !groupFilter || groupOf(i, catsQ.data ?? []) === groupFilter);

  function closeModal() { setOpenItem(null); setAction(null); }
  function onDone() {
    closeModal();
    qc.invalidateQueries({ queryKey: ['inv-items', clubId] });
    qc.invalidateQueries({ queryKey: ['inv-mov', clubId] });
    qc.invalidateQueries({ queryKey: ['inv-loans', clubId] });
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h1 className="text-2xl font-display font-semibold tracking-wide text-secondary">Inventario</h1>
        {canWrite && tab === 'inventory' && <Button size="sm" onClick={() => setCreateOpen(true)}><PackagePlus className="h-4 w-4 mr-1" />Crear ítem</Button>}
      </div>
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !canRead && <EmptyState title="Sin permiso" description="No tienes permiso para ver inventario." />}
      {clubId && canRead && (
        <div className="space-y-3">
          <div className="flex gap-2 mb-1">
            {(['inventory', 'loans', 'movements'] as const).map((t) => (
              <Button key={t} size="sm" variant={tab === t ? 'default' : 'outline'} onClick={() => setTab(t)}>
                {t === 'inventory' ? 'Inventario' : t === 'loans' ? 'Préstamos' : 'Movimientos'}
              </Button>
            ))}
          </div>

          {tab === 'inventory' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {GROUPS.map((g) => {
                  const count = (itemsQ.data ?? []).filter((i: any) => groupOf(i, catsQ.data ?? []) === g.key).length;
                  const active = groupFilter === g.key;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setGroupFilter((prev) => (prev === g.key ? null : g.key))}
                      className={`relative rounded-xl border bg-white p-3 flex flex-col items-center justify-center gap-1 transition ${active ? 'border-primary ring-1 ring-primary/30' : 'border-border hover:border-primary/40'}`}
                    >
                      <g.icon className="h-5 w-5" style={{ color: clubColor }} />
                      <span className="text-xs font-medium">{g.label}</span>
                      <span
                        className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full border-2 bg-white flex items-center justify-center text-[10px] font-semibold"
                        style={{ borderColor: clubColor, color: clubColor }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {itemsQ.isLoading && <div className="text-muted">Cargando...</div>}
              {itemsQ.error && <ErrorState message={(itemsQ.error as any)?.message} onRetry={() => itemsQ.refetch()} />}
              {!itemsQ.isLoading && filteredItems.length === 0 && (
                <EmptyState title="Sin ítems" description={groupFilter ? 'No hay ítems en este grupo.' : 'Crea el primer ítem.'} />
              )}
              {filteredItems.map((i: any) => (
                <Card key={i.id}><CardContent className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{i.name} <span className="text-muted font-normal">({i.sku})</span></div>
                    <div className="text-xs text-muted truncate">Disp. {i.qtyAvailable} · Prestado {i.qtyOnLoan}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {i.isLowStock && <Badge className="bg-warning text-white">Bajo stock</Badge>}
                    <Badge>{i.kind}</Badge>
                    <button className="text-primary hover:opacity-80 disabled:opacity-40" aria-label="Acciones" disabled={!canWrite} title={!canWrite ? 'Sin permiso de edición' : undefined} onClick={() => { setOpenItem(i.id); setAction(null); }}><RefreshCw className="h-5 w-5" /></button>
                  </div>
                </CardContent></Card>
              ))}
            </div>
          )}

          {tab === 'loans' && (
            <div className="space-y-3">
              {loansQ.data && loansQ.data.length > 0 ? (
                <Card><CardContent className="p-4 space-y-2">
                  <h3 className="font-semibold">Préstamos</h3>
                  {loansQ.data.filter((l: any) => l.status === 'open' || l.status === 'partially_returned').map((l: any) => <LoanRow key={l.id} clubId={clubId} loan={l} items={itemsQ.data ?? []} onDone={() => { loansQ.refetch(); itemsQ.refetch(); movQ.refetch(); }} />)}
                </CardContent></Card>
              ) : (
                <EmptyState title="Sin préstamos" description="No hay préstamos abiertos." />
              )}
            </div>
          )}

          {tab === 'movements' && (
            <Card><CardContent className="p-4">
              <h3 className="font-semibold mb-2">Movimientos</h3>
              {movQ.data?.slice(0, 20).map((m: any) => (
                <div key={m.id} className="text-sm border-b border-border py-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium truncate">{m.itemName ?? m.itemSku ?? m.itemId?.slice(0, 6)} <span className="text-muted font-normal">· {MOVE_LABELS[m.type] ?? m.type}</span></span>
                    <span className="shrink-0 flex items-center gap-1.5">
                      <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">cant: {m.quantity}</span>
                      <span className="text-muted text-xs">{m.createdAt?.slice(0, 10)}</span>
                    </span>
                  </div>
                  {m.recipientName && <div className="text-xs text-muted truncate">→ {m.recipientName}</div>}
                </div>
              ))}
              {movQ.data?.length === 0 && <div className="text-sm text-muted">Sin movimientos</div>}
            </CardContent></Card>
          )}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={(o) => { if (!o) setCreateOpen(false); }}>
        <DialogContent>
          <DialogHeader title="Crear ítem" />
          <CreateItemForm clubId={clubId!} categories={catsQ.data ?? []} onDone={() => { setCreateOpen(false); qc.invalidateQueries({ queryKey: ['inv-items', clubId] }); qc.invalidateQueries({ queryKey: ['inv-cats', clubId] }); }} />
        </DialogContent>
      </Dialog>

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
              <ActionPanel clubId={clubId!} itemId={openItem!} action={action} categories={catsQ.data ?? []} onDone={onDone} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActionPanel({ clubId, itemId, action, categories, onDone }: { clubId: string; itemId: string; action: Action; categories: any[]; onDone: () => void }) {
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');
  const [recipientType, setRecipientType] = useState('other');
  const [recipient, setRecipient] = useState<{ id?: string; name?: string }>({});
  const [dueOn, setDueOn] = useState(today());
  const [direction, setDirection] = useState('in');
  const [categoryId, setCategoryId] = useState('');
  const [returnOn, setReturnOn] = useState('');
  const maxReturn = (() => { const d = new Date(); d.setDate(d.getDate() + 5); return d.toISOString().slice(0, 10); })();
  const minReturn = today();
  const mut = useMutation({
    mutationFn: async () => {
      const q = Number(quantity);
      if (action === 'lot') return inventoryApi.lotIn(clubId, itemId, { quantity: q, unitCost: unitCost || undefined, receivedOn: today() });
      if (action === 'writeoff') return inventoryApi.writeOff(clubId, itemId, { quantity: q, reason });
      if (action === 'loan') return inventoryApi.loan(clubId, itemId, { quantity: q, recipient: { type: recipientType, id: recipient.id, name: recipient.name }, dueOn: dueOn || undefined });
      if (action === 'permanent') return inventoryApi.permanent(clubId, itemId, { quantity: q, recipient: { type: recipientType, id: recipient.id, name: recipient.name }, reason: reason || undefined });
      if (action === 'maintenance') return inventoryApi.maintenance(clubId, itemId, { quantity: q, returnOn, note: reason || undefined });
      if (categoryId) {
        const cat = categories.find((c) => c.id === categoryId);
        await inventoryApi.updateItem(clubId, itemId, { categoryId, kind: cat?.kind });
      }
      return inventoryApi.adjust(clubId, itemId, { direction, quantity: q, reason });
    },
    onSuccess: onDone,
  });
  const needsRecipient = action === 'loan' || action === 'permanent';
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium capitalize">{ACTIONS.find((a) => a.key === action)?.label}</div>
      <div className="flex gap-2 items-end flex-wrap">
        <div className="space-y-1"><Label>Cantidad</Label><Input className="h-9 w-24" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
        {action === 'lot' && <div className="space-y-1"><Label>Precio unitario</Label><Input className="h-9 w-32" type="number" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="0.00" /></div>}
        {action === 'adjust' && <div className="space-y-1"><Label>Dirección</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value={direction} onChange={(e) => setDirection(e.target.value)}><option value="in">Entrada</option><option value="out">Salida</option></select></div>}
        {needsRecipient && <div className="space-y-1"><Label>Destinatario</Label>
          <select className="h-9 rounded-sm border border-border bg-white px-2" value={recipientType} onChange={(e) => { setRecipientType(e.target.value); setRecipient({}); }}><option value="other">Otro</option><option value="athlete">Atleta</option><option value="staff">Staff</option></select></div>}
        {action === 'maintenance' && <div className="space-y-1"><Label>Fecha de retorno</Label><Input className="h-9" type="date" value={returnOn} min={minReturn} max={maxReturn} onChange={(e) => setReturnOn(e.target.value)} /></div>}
      </div>
      {action === 'adjust' && categories.length > 0 && (
        <div className="space-y-1"><Label>Categoría del ítem</Label>
          <select className="h-9 w-full rounded-sm border border-border bg-white px-2" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sin cambio</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}
          </select>
        </div>
      )}
      {needsRecipient && recipientType !== 'other' && (
        <RecipientPicker clubId={clubId} type={recipientType} value={recipient} onChange={setRecipient} />
      )}
      {needsRecipient && recipientType === 'other' && <div className="space-y-1"><Label>Nombre destinatario</Label><Input className="h-9" value={recipient.name ?? ''} onChange={(e) => setRecipient({ name: e.target.value })} /></div>}
      {action === 'loan' && <div className="space-y-1"><Label>Vence</Label><Input className="h-9" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></div>}
      {(action === 'writeoff' || action === 'permanent' || action === 'adjust' || action === 'maintenance') && <div className="space-y-1"><Label>{action === 'maintenance' ? 'Nota' : 'Motivo'}</Label><Input className="h-9" value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
      {action === 'maintenance' && <div className="text-xs text-muted">Máximo 5 días. Durante el mantenimiento esas existencias quedan fuera de disponibilidad.</div>}
      {mut.error && <div className="text-sm text-danger">{(mut.error as any)?.data?.error?.message ?? 'Error'}</div>}
      <div className="flex gap-2"><Button size="sm" disabled={mut.isPending || (action === 'maintenance' && !returnOn)} onClick={() => mut.mutate()}>Confirmar</Button><Button size="sm" variant="ghost" onClick={onDone}>Cancelar</Button></div>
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
      <div className="shrink-0 flex flex-col items-end gap-1">
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs border-primary text-primary" onClick={() => setOpen(true)}>Devolver</Button>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] ${due.cls}`}>{due.label}</span>
      </div>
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

const KIND_LABELS: Record<string, string> = { asset: 'Activo', training_material: 'Material', apparel: 'Indumentaria' };

function slugSku(name: string): string {
  return name.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

function CreateItemForm({ clubId, categories, onDone }: { clubId: string; categories: any[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [skuTouched, setSkuTouched] = useState(false);
  const [qty, setQty] = useState('0');
  const [catSel, setCatSel] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState('training_material');
  const [error, setError] = useState<string | null>(null);

  const createCat = useMutation({ mutationFn: (body: any) => inventoryApi.createCategory(clubId, body) });
  const createItem = useMutation({
    mutationFn: async () => {
      let categoryId = catSel;
      if (catSel === '__new__') {
        const c: any = await createCat.mutateAsync({ name: newCatName.trim(), kind: newCatKind });
        categoryId = c.id;
      }
      const cat = [...categories, ...(catSel === '__new__' ? [{ id: categoryId, kind: newCatKind }] : [])].find((c) => c.id === categoryId);
      return inventoryApi.createItem(clubId, { categoryId, sku: sku || slugSku(name), name: name.trim(), kind: cat?.kind ?? 'asset', initialQuantity: Number(qty) });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['inv-items', clubId] }); qc.invalidateQueries({ queryKey: ['inv-cats', clubId] }); onDone(); },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });

  return (
    <div className="space-y-3">
      {error && <div className="text-sm text-danger">{error}</div>}
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => { setName(e.target.value); if (!skuTouched) setSku(slugSku(e.target.value)); }} /></div>
      <div className="space-y-1"><Label>SKU</Label><Input value={sku} onChange={(e) => { setSku(e.target.value); setSkuTouched(true); }} placeholder="Se deriva del nombre" /></div>
      <div className="space-y-1"><Label>Categoría</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={catSel} onChange={(e) => setCatSel(e.target.value)}>
          <option value="">Selecciona una categoría...</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({KIND_LABELS[c.kind] ?? c.kind})</option>)}
          <option value="__new__">➕ Crear categoría</option>
        </select>
      </div>
      {catSel === '__new__' && (
        <div className="rounded-sm border border-border p-2 space-y-2 bg-slate-50">
          <div className="space-y-1"><Label>Nombre nueva categoría</Label><Input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} /></div>
          <div className="space-y-1"><Label>Tipo</Label>
            <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={newCatKind} onChange={(e) => setNewCatKind(e.target.value)}>
              <option value="asset">Activo</option><option value="training_material">Material</option><option value="apparel">Indumentaria</option>
            </select>
          </div>
        </div>
      )}
      <div className="space-y-1"><Label>Cantidad inicial</Label><Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
      <div className="flex flex-col sm:flex-row gap-2">
        <Button className="flex-1" disabled={createItem.isPending || !name.trim() || !catSel || (catSel === '__new__' && !newCatName.trim())} onClick={() => createItem.mutate()}>
          {createItem.isPending ? 'Creando...' : 'Crear ítem'}
        </Button>
        <Button variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </div>
  );
}