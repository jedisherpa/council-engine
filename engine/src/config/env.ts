import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  LLM_PROVIDER_DEFAULT: z.enum(['morpheus', 'groq', 'auto']).default('morpheus'),
  RUNTIME_ENV: z.enum(['local', 'staging', 'production']).default(
    process.env.NODE_ENV === 'production' ? 'production' : 'local'
  ),
  MISSION_STUB_FALLBACK_ENABLED: z.coerce.boolean().default(true),
  GOVERNANCE_DIR: z.string().optional(),
  CONDUCTOR_PRIVATE_KEY: z.string().min(1).default('dev-conductor-secret'),

  MORPHEUS_BASE_URL: z.string().url(),
  MORPHEUS_API_KEY: z.string().min(1),
  MORPHEUS_MODEL: z.string().min(1),
  MORPHEUS_ORCHESTRATOR_MODEL: z.string().min(1),
  MORPHEUS_FALLBACK_MODEL: z.string().min(1),

  GROQ_BASE_URL: z.string().url(),
  GROQ_API_KEY: z.string().min(1),
  GROQ_MODEL: z.string().min(1),
  GROQ_ORCHESTRATOR_MODEL: z.string().min(1),
  GROQ_FALLBACK_API_KEY: z.string().min(1),

  LLM_RETRY_DELAY_MS: z.coerce.number().int().positive().default(1000),
  LLM_HEALTH_CHECK_DELAY_MS: z.coerce.number().int().positive().default(15000),

  EMAIL_PROVIDER: z.enum(['ghl', 'none']).default('ghl'),
  GHL_BASE_URL: z.string().url().optional(),
  GHL_API_TOKEN: z.string().optional(),
  GHL_LOCATION_ID: z.string().optional(),
  GHL_EMAIL_FROM: z.string().optional(),
  GHL_EMAIL_FROM_NAME: z.string().optional(),
  GHL_EMAIL_REPLY_TO: z.string().optional(),

  ADMIN_TOKEN: z.string().optional(),

  PORT: z.coerce.number().int().positive().default(3001),
  CORS_ORIGINS: z.string().min(1),

  LENS_PACK: z.string().min(1),
  DEFAULT_GROUP_SIZE: z.coerce.number().int().min(2).max(12).default(6),
  SWAP_WINDOW_ENABLED: z.coerce.boolean().default(true),
  SEASON_MEMORY_ENABLED: z.coerce.boolean().default(true),
  POSITION_REVEAL_SECONDS: z.coerce.number().int().min(5).max(120).default(15)
});

export const env = envSchema.parse(process.env);
