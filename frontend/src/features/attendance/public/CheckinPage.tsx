import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '@/api/client';
import { Button } from '@/components/ui/button';

export function CheckinPage() {
  const loc = useLocation();
  const token = new URLSearchParams(loc.hash.slice(1)).get('token') ?? '';
  const [state, setState] = useState<'idle' | 'locating' | 'done' | 'error'>('idle');
  const [results, setResults] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  function share() {
    if (!navigator.geolocation) { setError('Tu navegador no soporta ubicación'); setState('error'); return; }
    setState('locating'); setError(null);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const r = await apiFetch<any>('/api/v1/public/attendance/locate', {
          method: 'POST', headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
        });
        setResults(r.results); setState('done');
      } catch (e: any) { setError(e?.data?.error?.message ?? e.message); setState('error'); }
    }, (e) => { setError(e.message); setState('error'); }, { enableHighAccuracy: true, timeout: 15000 });
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 max-w-md text-center space-y-4">
        <div className="font-display text-3xl text-primary">SClub</div>
        {state === 'done' ? (
          <>
            <div className="text-5xl">✅</div>
            {results.map((r) => <div key={r.sessionId} className="text-lg font-medium capitalize">{r.status}{typeof r.distance === 'number' ? ` · ${Math.round(r.distance)} m` : ''}</div>)}
            <p className="text-muted text-sm">Tu asistencia quedó registrada.</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Marca tu asistencia</h1>
            <p className="text-muted text-sm">Necesitamos tu ubicación para confirmar la sesión.</p>
            {error && <div className="text-danger text-sm">{error}</div>}
            <Button className="w-full" disabled={state === 'locating' || !token} onClick={share}>
              {state === 'locating' ? 'Obteniendo ubicación...' : 'Compartir ubicación'}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}