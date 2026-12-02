import * as R from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';

export function Dialog({ open, onOpenChange, children }: { open: boolean; onOpenChange: (o: boolean) => void; children: React.ReactNode }) {
  return <R.Root open={open} onOpenChange={onOpenChange}>{children}</R.Root>;
}

export function DialogContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <R.Portal>
      <R.Overlay className="fixed inset-0 bg-black/40 z-40" />
      <R.Content className={cn('fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[92vw] max-w-md max-h-[85vh] overflow-y-auto rounded-lg bg-white p-5 shadow-lg', className)}>
        {children}
      </R.Content>
    </R.Portal>
  );
}

export function DialogHeader({ title }: { title: string }) {
  return <R.Title className="text-lg font-semibold mb-3">{title}</R.Title>;
}