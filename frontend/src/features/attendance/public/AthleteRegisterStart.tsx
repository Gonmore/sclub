import { useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { env } from '@/config/env';

export function AthleteRegisterStart() {
  const loc = useLocation();
  const c = new URLSearchParams(loc.search).get('c') ?? '';
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="bg-white rounded-lg shadow-sm p-8 max-w-md text-center space-y-4">
        <div className="font-display text-3xl text-primary">SClub</div>
        <h1 className="text-xl font-semibold">Registro de atletas</h1>
        <p className="text-muted text-sm">Usa tu cuenta Google para registrarte y completar tus datos.</p>
        <a href={`${env.VITE_API_BASE_URL}/api/v1/public/athlete/register?c=${encodeURIComponent(c)}`} className="block">
          <Button className="w-full">Continuar con Google</Button>
        </a>
      </div>
    </div>
  );
}