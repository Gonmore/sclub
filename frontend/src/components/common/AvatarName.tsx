import { cn } from '@/lib/utils';

export function AvatarName({ firstName, lastName, avatarUrl, size = 40 }: { firstName: string; lastName: string; avatarUrl?: string | null; size?: number }) {
  const initials = `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase() || '?';
  return (
    <div className="flex items-center gap-2">
      <div style={{ width: size, height: size }} className="rounded-full overflow-hidden bg-primary text-white flex items-center justify-center text-sm font-semibold shrink-0">
        {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : initials}
      </div>
    </div>
  );
}