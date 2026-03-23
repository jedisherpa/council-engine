import { env } from '../config/env.js';
import type { LensPack } from '../config/lensPack.js';
import type { Council, Player, Response as CouncilResponse } from '../db/schema.js';
import { createSynthesisArtifact, updateCouncilStatus } from '../db/queries.js';
import type { WebSocketHub } from '../ws/hub.js';
import { generatePositionSummary, streamClashes, streamSynthesis } from '../llm/service.js';
import { withLensIds } from './lensAssignment.js';
import type { ChatChunk } from '../llm/types.js';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type EnginePhase = 'idle' | 'positions' | 'clash' | 'synthesis' | 'complete' | 'error';

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function latestResponses(responses: CouncilResponse[]): CouncilResponse[] {
  const latest = new Map<string, CouncilResponse>();
  for (const response of responses) {
    if (!latest.has(response.playerId)) {
      latest.set(response.playerId, response);
    }
  }
  return Array.from(latest.values());
}

function isAsyncIterable<T>(value: unknown): value is AsyncIterable<T> {
  return value != null && typeof (value as AsyncIterable<T>)[Symbol.asyncIterator] === 'function';
}

export class DeliberationEngine {
  private phase: EnginePhase = 'idle';
  private act = 0;
  private running = false;
  private advanceRequested = false;
  private advanceResolver: (() => void) | null = null;

  private notifyAdmin(reason: string) {
    this.params.wsHub.broadcast('admin', this.params.council.id, {
      type: 'state_refresh',
      reason
    });
  }

  constructor(
    private params: {
      council: Council;
      players: Player[];
      responses: CouncilResponse[];
      lensPack: LensPack;
      wsHub: WebSocketHub;
      force?: boolean;
      onComplete?: () => void;
    }
  ) {}

  getState() {
    return { phase: this.phase, act: this.act };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.run()
      .catch((err) => {
        console.error('Deliberation engine failed', err);
        this.phase = 'error';
        this.params.wsHub.broadcast('deliberation', this.params.council.id, {
          type: 'deliberation_error',
          message: err instanceof Error ? err.message : 'Deliberation failed'
        });
        this.params.wsHub.broadcast('admin', this.params.council.id, {
          type: 'deliberation_error',
          message: err instanceof Error ? err.message : 'Deliberation failed'
        });
        this.notifyAdmin('error');
      })
      .finally(() => {
        this.running = false;
        if (this.phase !== 'error') {
          this.phase = 'complete';
          this.params.onComplete?.();
        }
      });
  }

  forceAdvance() {
    if (this.phase === 'error') {
      this.phase = 'complete';
      this.params.onComplete?.();
      this.notifyAdmin('dismiss_error');
      return;
    }
    this.advanceRequested = true;
    if (this.advanceResolver) {
      this.advanceResolver();
    }
  }

  private consumeAdvance(): boolean {
    if (!this.advanceRequested) return false;
    this.advanceRequested = false;
    return true;
  }

  private async waitOrAdvance(ms: number): Promise<boolean> {
    if (this.consumeAdvance()) return true;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.advanceResolver = null;
        resolve(false);
      }, ms);
      this.advanceResolver = () => {
        clearTimeout(timer);
        this.advanceResolver = null;
        this.advanceRequested = false;
        resolve(true);
      };
    });
  }

  private async run() {
    const { council, players, responses, lensPack, wsHub, force } = this.params;
    const provider = council.llmProvider as 'morpheus' | 'groq' | 'auto';
    const lensMap = new Map(withLensIds(lensPack).map((lens) => [lens.id, lens]));

    const latest = shuffle(latestResponses(responses));
    if (latest.length < 1) {
      throw new Error('Not enough responses to deliberate');
    }
    if (!force && latest.length < 2) {
      throw new Error('Not enough responses to deliberate');
    }

    await updateCouncilStatus(council.id, 'deliberation');
    wsHub.broadcast('lobby', council.id, { type: 'game_state_changed', status: 'deliberation' });

    this.phase = 'positions';
    this.act = 1;
    wsHub.broadcast('deliberation', council.id, { type: 'act_start', act: 1, title: 'The Positions' });
    this.notifyAdmin('positions_start');

    for (const response of latest) {
      const player = players.find((p) => p.id === response.playerId);
      if (!player) continue;

      let summary = '';
      try {
        summary = await generatePositionSummary({
          lensPack,
          response: {
            avatarName: player.avatarName,
            epistemology: player.epistemology,
            content: response.content
          },
          provider
        });
      } catch {
        summary = '';
      }

      const lens = lensMap.get(player.avatarId);

      wsHub.broadcast('deliberation', council.id, {
        type: 'position_reveal',
        seatNumber: player.seatNumber,
        avatarName: player.avatarName,
        epistemology: player.epistemology,
        signatureColor: lens?.signature_color?.hex ?? '',
        content: response.content,
        summary
      });

      const revealSeconds = council.positionRevealSeconds ?? env.POSITION_REVEAL_SECONDS;
      const forced = await this.waitOrAdvance(revealSeconds * 1000);
      if (forced) {
        break;
      }
    }

    wsHub.broadcast('deliberation', council.id, { type: 'position_complete' });

    const formattedResponses = latest.map((response) => {
      const player = players.find((p) => p.id === response.playerId);
      return {
        avatarName: player?.avatarName ?? 'Unknown',
        epistemology: player?.epistemology ?? 'Unknown',
        content: response.content
      };
    });

    this.phase = 'clash';
    this.act = 2;
    wsHub.broadcast('deliberation', council.id, { type: 'act_start', act: 2, title: 'The Clash' });
    this.notifyAdmin('clash_start');

    let clashText = '';
    if (latest.length < 2) {
      clashText = 'Not enough responses to generate clashes.';
    } else {
      const clashStream = await streamClashes({
        lensPack,
        question: council.question,
        responses: formattedResponses,
        provider
      });

      if (isAsyncIterable<ChatChunk>(clashStream)) {
        for await (const chunk of clashStream) {
          if (this.consumeAdvance()) {
            break;
          }
          const delta = chunk.choices?.[0]?.delta?.content ?? '';
          clashText += delta;
          wsHub.broadcast('deliberation', council.id, {
            type: 'clash_stream',
            clashIndex: 0,
            delta
          });
        }
      } else {
        const response = clashStream as { choices?: Array<{ message?: { content?: string } }> };
        clashText = response.choices?.[0]?.message?.content ?? '';
      }
    }

    await createSynthesisArtifact({
      councilId: council.id,
      artifactType: 'clash',
      content: clashText
    });

    wsHub.broadcast('deliberation', council.id, {
      type: 'clash_complete',
      clashIndex: 0,
      content: clashText
    });

    this.phase = 'synthesis';
    this.act = 3;
    wsHub.broadcast('deliberation', council.id, { type: 'act_start', act: 3, title: 'The Synthesis' });
    this.notifyAdmin('synthesis_start');

    const artifacts: Record<string, string> = {};
    const order: Array<'consensus' | 'options' | 'paradox' | 'minority'> = [
      'consensus',
      'options',
      'paradox',
      'minority'
    ];

    let forceFinish = false;
    for (const artifact of order) {
      if (this.consumeAdvance()) {
        forceFinish = true;
        break;
      }

      wsHub.broadcast('deliberation', council.id, { type: 'synthesis_start', artifact });
      const stream = await streamSynthesis({
        lensPack,
        question: council.question,
        responses: formattedResponses,
        artifact,
        prior: {
          consensus: artifacts.consensus,
          options: artifacts.options,
          clashes: clashText
        },
        provider
      });

      let content = '';
      if (isAsyncIterable<ChatChunk>(stream)) {
        for await (const chunk of stream) {
          if (this.consumeAdvance()) {
            forceFinish = true;
            break;
          }
          const delta = chunk.choices?.[0]?.delta?.content ?? '';
          content += delta;
          wsHub.broadcast('deliberation', council.id, {
            type: 'synthesis_stream',
            artifact,
            delta
          });
        }
      } else {
        const response = stream as { choices?: Array<{ message?: { content?: string } }> };
        content = response.choices?.[0]?.message?.content ?? '';
      }

      artifacts[artifact] = content;
      await createSynthesisArtifact({
        councilId: council.id,
        artifactType: artifact,
        content
      });

      wsHub.broadcast('deliberation', council.id, { type: 'synthesis_complete', artifact });

      if (forceFinish) {
        break;
      }
    }

    if (forceFinish) {
      wsHub.broadcast('deliberation', council.id, { type: 'synthesis_complete', artifact: 'forced' });
    }

    wsHub.broadcast('deliberation', council.id, { type: 'deliberation_complete' });
    await updateCouncilStatus(council.id, 'archive');
    wsHub.broadcast('lobby', council.id, { type: 'game_state_changed', status: 'archive' });
    this.notifyAdmin('archive');
  }
}

export class DeliberationManager {
  private engines = new Map<string, DeliberationEngine>();

  start(params: {
    council: Council;
    players: Player[];
    responses: CouncilResponse[];
    lensPack: LensPack;
    wsHub: WebSocketHub;
    force?: boolean;
  }) {
    if (this.engines.has(params.council.id)) {
      return this.engines.get(params.council.id) ?? null;
    }
    const engine = new DeliberationEngine({
      ...params,
      onComplete: () => {
        this.engines.delete(params.council.id);
      }
    });
    this.engines.set(params.council.id, engine);
    engine.start();
    return engine;
  }

  forceAdvance(councilId: string) {
    this.engines.get(councilId)?.forceAdvance();
  }

  getState(councilId: string) {
    return this.engines.get(councilId)?.getState() ?? null;
  }
}

export const deliberationManager = new DeliberationManager();
