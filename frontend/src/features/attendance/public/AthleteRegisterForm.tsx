import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function AthleteRegisterForm() {
  const loc = useLocation();
  const token = new URLSearchParams(loc.hash.slice(1)).get('token') ?? '';
  const linked = new URLSearchParams(loc.hash.slice(1)).get('linked') === '1';
  const [done, setDone] = useState(linked);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ firstName: '', lastName: '', documentType: 'CI', documentNumber: '', birthDate: '', sex: 'male', phone: '' });
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  async function submit() {
    setError(null);
    try { await apiFetch('/api/v1/public/athlete/register/complete', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(f) }); setDone(true); }
    catch (e: any) { setError(e?.data?.error?.message ?? e.message); }
  }
  if (done) return <div className="min-h-screen flex items-center justify-center"><div className="bg-white rounded-lg p-8 text-center"><div className="text-5xl">✅</div><h1 className="text-xl font-semibold mt-2">Registro completado</h1></div></div>;
  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-md mx-auto space-y-4">
        <div className="font-display text-3xl text-primary text-center">SClub</div>
        <Card><CardContent className="p-4 space-y-3">
          <div className="space-y-1"><Label>Nombre</Label><Input value={f.firstName} onChange={(e) => set('firstName', e.target.value)} /></div>
          <div className="space-y-1"><Label>Apellido</Label><Input value={f.lastName} onChange={(e) => set('lastName', e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label>Tipo doc.</Label><Input value={f.documentType} onChange={(e) => set('documentType', e.target.value)} /></div>
            <div className="spacey-1 space-y-1"><Label>Nº doc.</Label><Input value={f.documentNumber} onChange={(e) => set('documentNumber', e.target.value)} /></div>
          </div>
          <div className="space-y-1"><Label>Nacimiento</Label><Input type="date" value={f.birthDate} onChange={(e) => set('birthDate', e.target.value)} /></div>
          <div className="space-y-1"><Label>Sexo</Label><select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={f.sex} onChange={(e) => set('sex', e.target.value)}><option value="male">Masculino</option><option value="female">Femenino</option></select></div>
          {error && <div className="text-danger text-sm">{error}</div>}
          <Button className="w-full" disabled={!f.firstName || !f.lastName || !f.documentNumber || !f.birthDate} onClick={submit}>Enviar</Button>
        </CardContent></Card>
      </div>
    </div>
  );
}