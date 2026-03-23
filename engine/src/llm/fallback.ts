import { env } from '../config/env.js';
import { createOpenAIClient } from './openaiClient.js';
import type { ChatParams, ChatResponse, ChatChunk } from './types.js';
import type { ProviderSpec } from './providers.js';

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tryChat(
  spec: ProviderSpec,
  params: ChatParams
): Promise<ChatResponse | AsyncIterable<ChatChunk>> {
  const client = createOpenAIClient({
    name: spec.name,
    baseUrl: spec.baseUrl,
    apiKey: spec.apiKey,
    timeoutMs: env.LLM_HEALTH_CHECK_DELAY_MS
  });
  return client.chat(params);
}

export async function callWithRetry(
  spec: ProviderSpec,
  params: ChatParams
): Promise<ChatResponse | AsyncIterable<ChatChunk>> {
  const primaryPromise = tryChat(spec, params);

  if (!spec.fallbackApiKey) {
    return primaryPromise;
  }

  const fallbackKeySpec: ProviderSpec = {
    ...spec,
    apiKey: spec.fallbackApiKey
  };

  const fallbackKeyPromise = delay(env.LLM_RETRY_DELAY_MS).then(() =>
    tryChat(fallbackKeySpec, params)
  );

  try {
    return await Promise.race([primaryPromise, fallbackKeyPromise]);
  } catch (err) {
    if (!spec.fallbackModel) {
      throw err;
    }
  }

  const fallbackModelSpec: ProviderSpec = {
    ...fallbackKeySpec,
    model: spec.fallbackModel
  };

  return tryChat(fallbackModelSpec, { ...params, model: spec.fallbackModel });
}
