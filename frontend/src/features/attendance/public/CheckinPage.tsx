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
        setResults((r.results ?? []).map((x: any) => ({ ...x, scannedAt: r.scannedAt }))); setState('done');
      } catch (e: any) {
        const code = e?.data?.error?.code;
        const msg = e?.data?.error?.message ?? e.message;
        if (code === 'PUBLIC_TOKEN_INVALID') setError('El enlace de asistencia expiró o no es válido. Vuelve a escanear el QR del club.');
        else if (code === 'ATHLETE_NOT_FOUND') setError('No encontramos tu cuenta de atleta para este club. Contacta al administrador.');
        else if (code === 'OUT_OF_GEOFENCE') setError('No estás dentro de la ubicación permitida para la sesión abierta.');
        else if (code === 'LOCATION_TOO_IMPRECISE') setError('La ubicación es poco precisa. Activa GPS y vuelve a intentar.');
        else setError(msg);
        setState('error');
      }
    }, (e) => { setError(e.message); setState('error'); }, { enableHighAccuracy: true, timeout: 15000 });
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 max-w-md text-center space-y-4">
        <div className="font-display text-3xl text-primary">SClub</div>
        {state === 'done' ? (
          <>
            <div className="text-5xl">✅</div>
            {results.map((r) => <div key={r.sessionId} className="space-y-1">
              <div className="text-lg font-medium capitalize">{r.status}{typeof r.distance === 'number' ? ` · ${Math.round(r.distance)} m` : ''}</div>
              <div className="text-xs text-muted">{r.scannedAt ? new Date(r.scannedAt).toLocaleString() : ''}{(r.lat != null && r.lng != null) ? ` · ${Number(r.lat).toFixed(5)}, ${Number(r.lng).toFixed(5)}` : ''}</div>
              {r.needsLocationResolution && <div className="text-xs text-warning">Ubicación de sesión pendiente: se confirmará por mayoría o por el entrenador.</div>}
            </div>)}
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