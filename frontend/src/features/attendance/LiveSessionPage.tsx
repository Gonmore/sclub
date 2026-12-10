import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { attendanceApi } from '@/api/endpoints/attendance';
import { useCtxStore } from '@/stores/context.store';
import { useMeContext } from '@/hooks/usePermissions';
import { env } from '@/config/env';

export function LiveSessionPage() {
  const { id } = useParams();
  const clubId = useCtxStore((s) => s.clubId);
  const me = useMeContext();
  const tenant = me.data?.tenants.find((t) => t.clubs.some((c) => c.id === clubId));
  const club = tenant?.clubs.find((c) => c.id === clubId);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try { const r = await attendanceApi.live(clubId!, id!); if (alive) { setData(r); setError(false); } }
      catch { if (alive) setError(true); }
    };
    load();
    const t = setInterval(load, Number(env.VITE_LIVE_POLL_MS));
    return () => { alive = false; clearInterval(t); };
  }, [clubId, id]);

  const qrUrl = club && tenant ? `${window.location.origin}/api/v1/public/attendance/checkin?c=${encodeURIComponent(`${tenant.slug}.${club.slug}`)}` : `${env.VITE_API_BASE_URL}/api/v1/public/attendance/checkin`;

  return (
    <div className="min-h-screen bg-secondary text-white flex flex-col items-center justify-center p-6 gap-6">
      {error && <div className="text-warning">Reconectando...</div>}
      <div className="bg-white p-4 sm:p-6 rounded-lg max-w-[86vw]">
        <QRCodeSVG value={qrUrl} size={280} level="M" className="w-full h-auto" />
      </div>
      <div className="text-center">
        <h1 className="text-2xl font-display">{data?.session?.title ?? 'Sesión'}</h1>
        <p className="text-white/70 text-sm">Comparte este QR · el atleta escanea, inicia sesión con Google y comparte su ubicación</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 text-center">
        {['expected', 'present', 'late', 'pending'].map((k) => (
          <div key={k} className="bg-white/10 rounded-lg px-6 py-4">
            <div className="text-3xl font-display">{data?.counts?.[k] ?? 0}</div>
            <div className="text-xs text-white/70 uppercase">{k}</div>
          </div>
        ))}
      </div>
      <Link to="/attendance" className="text-white/70 underline text-sm">Volver</Link>
    </div>
  );
}