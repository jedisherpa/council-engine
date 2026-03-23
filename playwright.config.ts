import { defineConfig, devices } from '@playwright/test';

const ENGINE_PORT = Number(process.env.ENGINE_PORT || 3101);
const ENGINE_URL = `http://localhost:${ENGINE_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: [
    {
      command: 'npm run dev -w engine',
      url: `${ENGINE_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: String(ENGINE_PORT),
        DATABASE_URL: process.env.DATABASE_URL || 'postgresql://council:council@localhost:5432/council',
        LLM_PROVIDER_DEFAULT: 'morpheus',
        MORPHEUS_BASE_URL: 'https://api.mor.org/api/v1',
        MORPHEUS_API_KEY: 'test',
        MORPHEUS_MODEL: 'hermes-3-llama-3.1-405b',
        MORPHEUS_ORCHESTRATOR_MODEL: 'venice:web',
        MORPHEUS_FALLBACK_MODEL: 'qwen3-235b',
        GROQ_BASE_URL: 'https://api.groq.com/openai/v1',
        GROQ_API_KEY: 'test',
        GROQ_MODEL: 'llama-3.3-70b-versatile',
        GROQ_ORCHESTRATOR_MODEL: 'llama-3.3-70b-versatile',
        GROQ_FALLBACK_API_KEY: 'test',
        EMAIL_PROVIDER: 'none',
        CORS_ORIGINS: 'http://localhost:5173',
        LENS_PACK: 'hands-of-the-void',
        LLM_HEALTH_CHECK_DELAY_MS: '1000',
        LLM_RETRY_DELAY_MS: '200'
      }
    },
    {
      command: 'npm run dev -w skins/council-nebula',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      env: {
        VITE_ENGINE_URL: ENGINE_URL
      }
    }
  ]
});
