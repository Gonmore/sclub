import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '@/api/client';

export function CheckinResultPage() {
  const loc = useLocation();
  const r = new URLSearchParams(loc.search).get('r') ?? '';
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState(false);
  useEffect(() => { apiFetch<any>(`/api/v1/public/attendance/result?r=${encodeURIComponent(r)}`).then(setData).catch(() => setError(true)); }, [r]);
  if (error) return <div className="min-h-screen flex items-center justify-center">Enlace expirado.</div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center text-muted">Cargando...</div>;
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 max-w-md text-center space-y-3">
        <div className="font-display text-3xl text-primary">SClub</div>
        <div className="text-5xl">✅</div>
        <h1 className="text-xl font-semibold">{data.athleteName}</h1>
        {data.results.map((r: any) => <div key={r.sessionId} className="text-lg capitalize">{r.status}</div>)}
      </div>
    </div>
  );
}