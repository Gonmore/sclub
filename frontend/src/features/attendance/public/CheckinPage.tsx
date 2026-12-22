import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '@/api/client';
import { Button } from '@/components/ui/button';

type ClubInfo = { id: string; name: string; logoUrl: string | null } | null;

export function CheckinPage() {
  const loc = useLocation();
  const token = new URLSearchParams(loc.hash.slice(1)).get('token') ?? '';
  const [state, setState] = useState<'idle' | 'locating' | 'done' | 'error'>('idle');
  const [results, setResults] = useState<any[]>([]);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [club, setClub] = useState<ClubInfo>(null);
  const [noOpenSession, setNoOpenSession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const timeText = scannedAt ? new Date(scannedAt).toLocaleString() : '';
  const locationText = location ? `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}` : '';
  const first = results[0];
  const message = results.length
    ? `Se marcó tu asistencia a la sesión ${first?.sessionTitle ?? 'registrada'} de la categoría ${first?.divisionNames?.join(', ') || 'sin categoría'} a las ${timeText}.`
    : `Se marcó tu asistencia en ${locationText} a las ${timeText}, pero no hay ninguna sesión activa de tu club alrededor.`;

  function closePage() {
    try { window.close(); } catch {}
    setTimeout(() => { if (!window.closed) window.location.href = '/'; }, 150);
  }

  async function shareImage() {
    setSharing(true);
    try {
      const canvas = await buildCard();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const file = new File([blob], 'asistencia.png', { type: 'image/png' });
        const nav = navigator as any;
        if (nav.canShare?.({ files: [file] })) {
          await nav.share({ files: [file], title: 'Asistencia', text: message });
          return;
        }
      }
      if ((navigator as any).share) {
        await (navigator as any).share({ title: 'Asistencia', text: message });
        return;
      }
      await navigator.clipboard.writeText(message);
      alert('Mensaje copiado');
    } catch (e: any) {
      if (e?.name !== 'AbortError') alert(e?.message ?? 'No se pudo compartir');
    } finally {
      setSharing(false);
    }
  }

  function share() {
    if (!navigator.geolocation) { setError('Tu navegador no soporta ubicación'); setState('error'); return; }
    setState('locating'); setError(null);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const r = await apiFetch<any>('/api/v1/public/attendance/locate', {
          method: 'POST', headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
        });
        setResults(r.results ?? []);
        setScannedAt(r.scannedAt ?? new Date().toISOString());
        setLocation(r.location ?? { lat: pos.coords.latitude, lng: pos.coords.longitude });
        setClub(r.club ?? null);
        setNoOpenSession(!!r.noOpenSession || !(r.results?.length));
        setState('done');
      } catch (e: any) {
        const code = e?.data?.error?.code;
        const msg = e?.data?.error?.message ?? e.message;
        if (code === 'PUBLIC_TOKEN_INVALID') setError('El enlace de asistencia expiró o no es válido. Vuelve a escanear el QR del club.');
        else if (code === 'ATHLETE_NOT_FOUND') setError('No encontramos tu cuenta de atleta para este club. Contacta al administrador.');
        else if (code === 'LOCATION_TOO_IMPRECISE') setError('La ubicación es poco precisa. Activa GPS y vuelve a intentar.');
        else setError(msg);
        setState('error');
      }
    }, (e) => { setError(e.message); setState('error'); }, { enableHighAccuracy: true, timeout: 15000 });
  }

  async function loadImage(src: string) {
    try {
      const res = await fetch(src);
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const i = new Image();
          i.onload = () => resolve(i);
          i.onerror = reject;
          i.src = url;
        });
        URL.revokeObjectURL(url);
        return img;
      }
    } catch {}
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = src;
    });
  }

  function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
    const words = text.split(' ');
    let line = '';
    let currentY = y;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, currentY);
        line = word;
        currentY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, currentY);
  }

  async function buildCard() {
    const width = 1080;
    const height = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(60, 60, width - 120, height - 120);

    let y = 120;
    if (club?.logoUrl) {
      try {
        const img = await loadImage(club.logoUrl);
        const size = 180;
        ctx.drawImage(img, (width - size) / 2, y, size, size);
        y += size + 30;
      } catch {}
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(club?.name ?? 'SClub', width / 2, y);
    y += 70;

    ctx.fillStyle = '#334155';
    ctx.font = '32px sans-serif';
    wrapText(ctx, message, width / 2, y, width - 160, 44);
    y += 180;

    ctx.fillStyle = '#64748b';
    ctx.font = '28px sans-serif';
    if (location) ctx.fillText(`Ubicación: ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`, width / 2, y);
    y += 44;
    if (timeText) ctx.fillText(`Hora: ${timeText}`, width / 2, y);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '24px sans-serif';
    ctx.fillText('SClub', width / 2, height - 90);
    return canvas;
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 max-w-md w-full text-center space-y-4">
        {club?.logoUrl ? (
          <img src={club.logoUrl} alt={club?.name ?? 'Club'} className="h-16 w-16 object-contain mx-auto" />
        ) : (
          <div className="font-display text-3xl text-primary">{club?.name ?? 'SClub'}</div>
        )}
        {state === 'done' ? (
          <>
            <div className="text-5xl">✅</div>
            <p className="text-lg font-medium">{message}</p>
            {results.length > 0 && first?.distance != null && (
              <p className="text-xs text-muted">Distancia: {Math.round(first.distance)} m</p>
            )}
            {noOpenSession && <p className="text-xs text-muted">Tu ubicación y hora quedaron registradas.</p>}
            <div className="flex gap-2">
              <Button className="flex-1" variant="outline" onClick={closePage}>Cerrar</Button>
              <Button className="flex-1" disabled={sharing} onClick={() => void shareImage()}>{sharing ? 'Compartiendo...' : 'Compartir'}</Button>
            </div>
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
