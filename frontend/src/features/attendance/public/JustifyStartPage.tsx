import { useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { env } from '@/config/env';

export function JustifyStartPage() {
  const loc = useLocation();
  const c = new URLSearchParams(loc.search).get('c') ?? '';
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 max-w-md text-center space-y-4">
        <div className="font-display text-3xl text-primary">SClub</div>
        <h1 className="text-xl font-semibold">Justificar inasistencia</h1>
        <p className="text-muted text-sm">Continúa con tu cuenta Google para enviar la justificación.</p>
        <a href={`${env.VITE_API_BASE_URL}/api/v1/public/absence/start?c=${encodeURIComponent(c)}`} className="block">
          <Button className="w-full">Continuar con Google</Button>
        </a>
      </div>
    </div>
  );
}