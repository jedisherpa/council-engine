import { createHash, createHmac, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type {
  BreakGlassContext,
  IntentValidationInput,
  IntentValidationResult,
  ThreadGovernanceState
} from '../governance/contactLensValidator.js';

export type C2Intent = string;

export type ClientEnvelope = {
  messageId: string;
  threadId: string;
  authorAgentId: string;
  intent: C2Intent;
  protocolVersion: string;
  schemaVersion: string;
  traceId: string;
  causationId: string[];
  idempotencyKey?: string;
  agentSignature: string;
};

export type CommitProof = {
  term: number;
  index: number;
  quorumSignatures: string[];
};

export type LedgerEnvelope = {
  sequence: number;
  prevMessageHash: string;
  timestamp: string;
  commitProof: CommitProof;
  conductorSignature: string;
};

export type LogEntry = {
  clientEnvelope: ClientEnvelope;
  ledgerEnvelope: LedgerEnvelope;
  payload: Record<string, unknown>;
};

export type ThreadRecord = {
  threadId: string;
  missionId: string;
  createdAt: string;
  createdBy: string;
  state: ThreadGovernanceState;
  entries: LogEntry[];
};

export type DispatchIntentInput = {
  threadId: string;
  missionId?: string;
  authorAgentId: string;
  intent: C2Intent;
  payload: Record<string, unknown>;
  protocolVersion?: string;
  schemaVersion?: string;
  traceId?: string;
  causationId?: string[];
  idempotencyKey?: string;
  prismHolderApproved?: boolean;
  breakGlass?: BreakGlassContext;
};

export class ConductorError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function canonicalize(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }

  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    const sorted: Record<string, unknown> = {};
    for (const [key, nested] of entries) {
      sorted[key] = sortValue(nested);
    }
    return sorted;
  }

  return value;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

type IntentValidator = (input: IntentValidationInput) => IntentValidationResult;

type ConductorOptions = {
  conductorSecret: string;
  validateIntent: IntentValidator;
};

type ThreadLogEntryEvent = {
  threadId: string;
  entry: LogEntry;
};

export class SphereConductor extends EventEmitter {
  private readonly threads = new Map<string, ThreadRecord>();
  private readonly idempotencyLedger = new Map<string, LogEntry>();
  private readonly conductorSecret: string;
  private readonly validateIntent: IntentValidator;
  private term = 1;
  private globalCommitIndex = 0;

  constructor(options: ConductorOptions) {
    super();
    this.conductorSecret = options.conductorSecret;
    this.validateIntent = options.validateIntent;
  }

  createThread(input: { threadId?: string; missionId?: string; createdBy: string }): ThreadRecord {
    const threadId = input.threadId ?? randomUUID();
    const existing = this.threads.get(threadId);
    if (existing) {
      return existing;
    }

    const thread: ThreadRecord = {
      threadId,
      missionId: input.missionId ?? randomUUID(),
      createdAt: new Date().toISOString(),
      createdBy: input.createdBy,
      state: 'ACTIVE',
      entries: []
    };

    this.threads.set(threadId, thread);
    return thread;
  }

  getThread(threadId: string): ThreadRecord | null {
    return this.threads.get(threadId) ?? null;
  }

  getThreadReplay(threadId: string, fromSequence = 1): LogEntry[] {
    const thread = this.getThread(threadId);
    if (!thread) {
      return [];
    }

    return thread.entries.filter((entry) => entry.ledgerEnvelope.sequence >= fromSequence);
  }

  listThreads(): ThreadRecord[] {
    return Array.from(this.threads.values()).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
  }

  setThreadState(threadId: string, state: ThreadGovernanceState): ThreadRecord | null {
    const thread = this.getThread(threadId);
    if (!thread) {
      return null;
    }

    thread.state = state;
    return thread;
  }

  markThreadDegradedNoLlm(threadId: string, reason: string): ThreadRecord | null {
    const thread = this.setThreadState(threadId, 'DEGRADED_NO_LLM');
    if (!thread) {
      return null;
    }

    void this.dispatchIntent({
      threadId,
      missionId: thread.missionId,
      authorAgentId: 'did:system:conductor',
      intent: 'SYSTEM_DEGRADED_NO_LLM',
      payload: { reason },
      prismHolderApproved: true,
      idempotencyKey: `degraded-${threadId}-${Date.now()}`
    });

    return thread;
  }

  dispatchIntent(input: DispatchIntentInput): LogEntry {
    const thread = this.createThread({
      threadId: input.threadId,
      missionId: input.missionId,
      createdBy: input.authorAgentId
    });

    const intent = input.intent;
    const idempotencyScope = input.idempotencyKey
      ? `${thread.threadId}:${input.authorAgentId}:${input.idempotencyKey}`
      : null;

    if (idempotencyScope && this.idempotencyLedger.has(idempotencyScope)) {
      return this.idempotencyLedger.get(idempotencyScope) as LogEntry;
    }

    const validation = this.validateIntent({
      intent,
      agentDid: input.authorAgentId,
      threadState: thread.state,
      prismHolderApproved: Boolean(input.prismHolderApproved),
      breakGlass: input.breakGlass
    });

    if (!validation.allowed) {
      throw new ConductorError(403, validation.code ?? 'UNAUTHORIZED_INTENT', validation.message ?? 'Intent rejected by governance policy');
    }

    const sequence = thread.entries.length + 1;
    const timestamp = new Date().toISOString();
    const prevMessageHash =
      thread.entries.length === 0
        ? 'GENESIS'
        : sha256(canonicalize(thread.entries[thread.entries.length - 1]));

    const clientEnvelopeBase = {
      messageId: randomUUID(),
      threadId: thread.threadId,
      authorAgentId: input.authorAgentId,
      intent,
      protocolVersion: input.protocolVersion ?? '1.3',
      schemaVersion: input.schemaVersion ?? '1.0',
      traceId: input.traceId ?? randomUUID(),
      causationId: input.causationId ?? [],
      idempotencyKey: input.idempotencyKey
    };

    const agentSignature = this.signPayload({
      envelope: clientEnvelopeBase,
      payload: input.payload,
      signer: input.authorAgentId
    });

    const clientEnvelope: ClientEnvelope = {
      ...clientEnvelopeBase,
      agentSignature
    };

    const ledgerEnvelopeBase = {
      sequence,
      prevMessageHash,
      timestamp,
      commitProof: {
        term: this.term,
        index: ++this.globalCommitIndex,
        quorumSignatures: ['conductor-quorum-simulated']
      }
    };

    const conductorSignature = this.signPayload({
      clientEnvelope,
      ledgerEnvelope: ledgerEnvelopeBase,
      payload: input.payload,
      signer: 'conductor'
    });

    const ledgerEnvelope: LedgerEnvelope = {
      ...ledgerEnvelopeBase,
      conductorSignature
    };

    const entry: LogEntry = {
      clientEnvelope,
      ledgerEnvelope,
      payload: input.payload
    };

    thread.entries.push(entry);

    if (input.intent === 'EMERGENCY_SHUTDOWN') {
      thread.state = 'HALTED';
    }

    if (idempotencyScope) {
      this.idempotencyLedger.set(idempotencyScope, entry);
    }

    const event: ThreadLogEntryEvent = { threadId: thread.threadId, entry };
    this.emit('log_entry', event);
    this.emit(`thread:${thread.threadId}`, entry);

    return entry;
  }

  haltAllThreads(input: {
    actorDid: string;
    actorRole: string;
    confirmerDid?: string;
    emergencyCredential?: string;
    reason: string;
    prismHolderApproved?: boolean;
  }): { haltedCount: number; threadIds: string[] } {
    const haltedIds: string[] = [];

    for (const thread of this.listThreads()) {
      this.dispatchIntent({
        threadId: thread.threadId,
        missionId: thread.missionId,
        authorAgentId: input.actorDid,
        intent: 'EMERGENCY_SHUTDOWN',
        payload: {
          reason: input.reason,
          actorRole: input.actorRole,
          confirmerDid: input.confirmerDid ?? null
        },
        prismHolderApproved: Boolean(input.prismHolderApproved),
        breakGlass: {
          actorDid: input.actorDid,
          actorRole: input.actorRole,
          confirmerDid: input.confirmerDid,
          emergencyCredential: input.emergencyCredential,
          reason: input.reason
        }
      });

      thread.state = 'HALTED';
      haltedIds.push(thread.threadId);
    }

    return { haltedCount: haltedIds.length, threadIds: haltedIds };
  }

  private signPayload(value: Record<string, unknown>): string {
    const canonical = canonicalize(value);
    return createHmac('sha256', this.conductorSecret).update(canonical).digest('hex');
  }
}
