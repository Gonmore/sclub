import { z } from 'zod';

const schema = z.object({
  VITE_API_BASE_URL: z.string().url(),
  VITE_APP_NAME: z.string().default('SClub'),
  VITE_LIVE_POLL_MS: z.coerce.number().int().min(1000).default(3000),
});

export const env = schema.parse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_APP_NAME: import.meta.env.VITE_APP_NAME,
  VITE_LIVE_POLL_MS: import.meta.env.VITE_LIVE_POLL_MS,
});
