import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <Inbox className="h-10 w-10 text-muted mb-3" />
      <h3 className="text-base font-semibold">{title}</h3>
      {description && <p className="text-sm text-muted mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <AlertCircle className="h-10 w-10 text-danger mb-3" />
      <h3 className="text-base font-semibold">Ocurrió un error</h3>
      <p className="text-sm text-muted mt-1 max-w-md">{message}</p>
      {onRetry && <Button variant="outline" className="mt-4" onClick={onRetry}>Reintentar</Button>}
    </div>
  );
}
