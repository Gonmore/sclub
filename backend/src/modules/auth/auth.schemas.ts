import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(1),
});

export const refreshResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number(),
});
