import type { LensPack } from '../config/lensPack.js';
import type { ChatChunk } from './types.js';
import { callWithRetry } from './fallback.js';
import { getProviderSet } from './providers.js';

function isAsyncIterable<T>(value: unknown): value is AsyncIterable<T> {
  return value != null && typeof (value as AsyncIterable<T>)[Symbol.asyncIterator] === 'function';
}

export type ResponseEntry = {
  avatarName: string;
  epistemology: string;
  content: string;
};

export function formatResponses(responses: ResponseEntry[]): string {
  return responses
    .map(
      (r) =>
        `=== Response from ${r.avatarName} (${r.epistemology}) ===\n${r.content.trim()}`
    )
    .join('\n\n');
}

export async function generateHint(params: {
  lens: LensPack['lenses'][number];
  question: string;
  provider: 'morpheus' | 'groq' | 'auto';
}) {
  const { generation } = getProviderSet(params.provider);
  const messages = [
    { role: 'system' as const, content: params.lens.prompt_template.system },
    {
      role: 'user' as const,
      content: `${params.lens.prompt_template.hint_instruction}\n\nQuestion: ${params.question}`
    }
  ];

  const resp = await callWithRetry(generation, {
    model: generation.model,
    messages,
    temperature: 0.7,
    max_tokens: 300
  });

  if (isAsyncIterable<ChatChunk>(resp)) {
    let out = '';
    for await (const chunk of resp) {
      const delta = chunk.choices?.[0]?.delta?.content ?? '';
      out += delta;
    }
    return out.trim();
  }

  return (resp.choices?.[0]?.message?.content ?? '').trim();
}

export async function generatePositionSummary(params: {
  lensPack: LensPack;
  response: ResponseEntry;
  provider: 'morpheus' | 'groq' | 'auto';
}) {
  const { orchestrator } = getProviderSet(params.provider);
  const messages = [
    { role: 'system' as const, content: params.lensPack.orchestrator.position_summary_prompt },
    {
      role: 'user' as const,
      content: `Summarize this position in one sentence.\n\n${params.response.content}`
    }
  ];

  const resp = await callWithRetry(orchestrator, {
    model: orchestrator.model,
    messages,
    temperature: 0.4,
    max_tokens: 120
  });

  if (isAsyncIterable<ChatChunk>(resp)) {
    let out = '';
    for await (const chunk of resp) {
      const delta = chunk.choices?.[0]?.delta?.content ?? '';
      out += delta;
    }
    return out.trim();
  }

  return (resp.choices?.[0]?.message?.content ?? '').trim();
}

export function streamClashes(params: {
  lensPack: LensPack;
  question: string;
  responses: ResponseEntry[];
  provider: 'morpheus' | 'groq' | 'auto';
}) {
  const { orchestrator } = getProviderSet(params.provider);
  const messages = [
    { role: 'system' as const, content: params.lensPack.orchestrator.clash_system_prompt },
    {
      role: 'user' as const,
      content: `Question: ${params.question}\n\n${formatResponses(params.responses)}\n\nIdentify the 2-4 most significant clashes.`
    }
  ];

  return callWithRetry(orchestrator, {
    model: orchestrator.model,
    messages,
    stream: true,
    temperature: 0.5
  });
}

export function streamSynthesis(params: {
  lensPack: LensPack;
  question: string;
  responses: ResponseEntry[];
  artifact: 'consensus' | 'options' | 'paradox' | 'minority';
  prior?: {
    consensus?: string;
    options?: string;
    clashes?: string;
  };
  provider: 'morpheus' | 'groq' | 'auto';
}) {
  const { orchestrator } = getProviderSet(params.provider);
  const base = `Question: ${params.question}\n\n${formatResponses(params.responses)}`;
  const instructions: Record<string, string> = {
    consensus:
      'Generate the Consensus Core: areas of agreement with confidence levels and endorsing avatars.',
    options:
      'Generate Decision Options: 2-4 distinct forks, each with assumptions, upsides, risks, endorsing avatars, and a quick test.',
    paradox:
      'Generate the Paradox Map: irreducible tensions and how options resolve or embrace them.',
    minority:
      'Generate Minority Reports: strongest dissenting views and what fails if they are correct.'
  };

  let extra = '';
  if (params.artifact === 'options' && params.prior?.consensus) {
    extra = `\n\nConsensus Core:\n${params.prior.consensus}`;
  }
  if (params.artifact === 'paradox' && params.prior?.clashes) {
    extra = `\n\nClashes:\n${params.prior.clashes}`;
  }
  if (params.artifact === 'minority') {
    if (params.prior?.consensus) extra += `\n\nConsensus Core:\n${params.prior.consensus}`;
    if (params.prior?.options) extra += `\n\nDecision Options:\n${params.prior.options}`;
  }

  const messages = [
    { role: 'system' as const, content: params.lensPack.orchestrator.synthesis_system_prompt },
    {
      role: 'user' as const,
      content: `${instructions[params.artifact]}\n\n${base}${extra}`
    }
  ];

  return callWithRetry(orchestrator, {
    model: orchestrator.model,
    messages,
    stream: true,
    temperature: 0.5
  });
}
