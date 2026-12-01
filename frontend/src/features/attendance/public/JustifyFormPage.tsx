import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';

export function JustifyFormPage() {
  const loc = useLocation();
  const token = new URLSearchParams(loc.hash.slice(1)).get('token') ?? '';
  const [ctx, setCtx] = useState<any>(null);
  const [sessionId, setSessionId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    apiFetch<any>('/api/v1/public/absence/context', { headers: { Authorization: `Bearer ${token}` } }).then(setCtx).catch(() => setError('Sesión expirada'));
  }, [token]);

  async function submit() {
    setError(null);
    try {
      await apiFetch('/api/v1/public/absence/requests', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ sessionId: sessionId || undefined, requestedDate: date, reason }) });
      setSent(true);
    } catch (e: any) { setError(e?.data?.error?.message ?? e.message); }
  }

  if (!ctx && !error) return <div className="min-h-screen flex items-center justify-center text-muted">Cargando...</div>;
  if (sent) return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 text-center space-y-3">
        <div className="text-5xl">✅</div>
        <h1 className="text-xl font-semibold">Solicitud enviada</h1>
        <p className="text-muted text-sm">Queda pendiente de revisión.</p>
        <div className="space-y-2 pt-4">
          {ctx.myRequests?.map((r: any) => <div key={r.id} className="text-sm flex justify-between gap-4"><span>{r.requestedDate}</span><Badge>{r.status}</Badge></div>)}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-md mx-auto space-y-4">
        <div className="font-display text-3xl text-primary text-center">SClub</div>
        <Card><CardContent className="p-4 space-y-3">
          <div className="space-y-1"><Label>Fecha</Label><input type="date" className="h-11 w-full rounded-sm border border-border bg-white px-2" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1"><Label>Sesión (opcional)</Label>
            <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
              <option value="">Todo el día</option>
              {ctx.sessions?.map((s: any) => <option key={s.id} value={s.id}>{s.title} · {s.scheduledStart}</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label>Motivo</Label><textarea className="w-full rounded-sm border border-border bg-white p-2" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          {error && <div className="text-danger text-sm">{error}</div>}
          <Button className="w-full" disabled={reason.trim().length < 5} onClick={submit}>Enviar</Button>
        </CardContent></Card>
      </div>
    </div>
  );
}