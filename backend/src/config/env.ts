import { z } from 'zod';

const bool = z.enum(['0', '1', 'true', 'false', 'TRUE', 'FALSE']).transform((v) => ['1', 'true', 'TRUE'].includes(v));
const int = z.coerce.number().int();
const csv = z.string().transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('SClub'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: bool.default('true'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: int.default(6010),
  API_PUBLIC_URL: z.string().url(),
  WEB_ORIGIN: z.string().url(),
  CORS_ORIGINS: csv.default('http://localhost:5173'),
  API_DOCS_ENABLED: bool.default('true'),

  DATABASE_URL: z.string().min(1),
  DATABASE_URL_TEST: z.string().optional(),
  DB_POOL_MAX: int.default(10),
  RUN_MIGRATIONS_ON_BOOT: bool.default('0'),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: int.min(1).default(30),
  REFRESH_COOKIE_NAME: z.string().default('sclub_rt'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  COOKIE_SECURE: bool.default('0'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  PASSWORD_MIN_LENGTH: int.min(8).default(10),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),
  OAUTH_STATE_TTL_MINUTES: int.min(1).default(10),

  PUBLIC_TOKEN_SECRET: z.string().min(32),
  PUBLIC_TOKEN_TTL_MINUTES: int.min(1).default(15),
ATTENDANCE_LOCATION_REQUIRED: bool.default('1'),
  ATTENDANCE_GEOFENCE_RADIUS_METERS: int.min(10).default(150),
  ATTENDANCE_LOCATION_ACCURACY_METERS: int.min(10).default(100),
  DEVICE_COOKIE_NAME: z.string().default('sclub_device'),
  DEVICE_COOKIE_SECRET: z.string().min(16),

  ATTENDANCE_DEFAULT_TOLERANCE_MINUTES: int.min(0).default(10),
  ATTENDANCE_DEFAULT_OPENS_BEFORE_MINUTES: int.min(0).default(30),
  ATTENDANCE_AUTO_CLOSE_GRACE_MINUTES: int.min(0).default(30),
  ATTENDANCE_GENERATE_DAYS_AHEAD: int.min(1).default(7),
  ABSENCE_REQUEST_MAX_DAYS_BACK: int.min(0).default(7),
  ABSENCE_REQUEST_MAX_DAYS_AHEAD: int.min(0).default(30),

  S3_ENDPOINT: z.string().url(),
  S3_PUBLIC_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: bool.default('1'),
  S3_PRESIGN_TTL_SECONDS: int.min(30).default(300),
  UPLOAD_MAX_MB_IMAGE: int.min(1).default(5),
  UPLOAD_MAX_MB_DOCUMENT: int.min(1).default(25),

  DEFAULT_CURRENCY: z.string().length(3).default('BOB'),
  DEFAULT_TIMEZONE: z.string().default('America/La_Paz'),
  DEFAULT_LOCALE: z.string().default('es-BO'),

  JOBS_ENABLED: bool.default('1'),
  RATE_LIMIT_GLOBAL_PER_MIN: int.min(1).default(300),
  RATE_LIMIT_AUTH_PER_MIN: int.min(1).default(10),
  RATE_LIMIT_PUBLIC_PER_MIN: int.min(1).default(30),

  RUN_SEED_ON_DEPLOY: bool.default('0'),
  SEED_PLATFORM_ADMIN_EMAIL: z.string().email().optional().or(z.literal('')),
  SEED_PLATFORM_ADMIN_NAME: z.string().optional().default(''),
  SEED_PLATFORM_ADMIN_PASSWORD: z.string().optional().default(''),
  SEED_DEMO_DATA: bool.default('0'),
}).superRefine((v, ctx) => {
  if (v.PUBLIC_TOKEN_SECRET === v.JWT_ACCESS_SECRET) {
    ctx.addIssue({ code: 'custom', path: ['PUBLIC_TOKEN_SECRET'], message: 'PUBLIC_TOKEN_SECRET must differ from JWT_ACCESS_SECRET' });
  }
  if (v.COOKIE_SAMESITE === 'none' && !v.COOKIE_SECURE) {
    ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'COOKIE_SECURE must be true when COOKIE_SAMESITE=none' });
  }
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${msg}`);
  }
  cached = parsed.data;
  return cached;
}

export const env = getEnv();
