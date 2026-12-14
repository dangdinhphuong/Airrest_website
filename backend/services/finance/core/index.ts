import { createHash } from 'node:crypto';
import { db, json, type Db, withTransaction } from '../../../database/pg';

export class FinanceCoreError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'FinanceCoreError';
  }
}

export interface FinanceActor {
  type: string;
  ref?: string;
}

export interface FinancialEventInput {
  legalEntityId: string;
  eventType: string;
  sourceType: string;
  sourceId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  correlationId?: string;
  causationId?: string;
  occurredAt: Date;
  effectiveAt: Date;
}

export interface JournalLineInput {
  accountCode: string;
  currency: string;
  debitMinor?: number;
  creditMinor?: number;
  dimensions?: Record<string, unknown>;
}

export interface PostJournalInput {
  event: FinancialEventInput;
  financePeriodId: string;
  lines: JournalLineInput[];
  memo?: string;
  actor: FinanceActor;
  requestId?: string;
  outboxTopic?: string;
}

export interface PostJournalResult {
  eventId: string;
  journalId: string;
  outboxId: string;
  duplicate: boolean;
}

export interface ReverseJournalInput {
  legalEntityId: string;
  originalJournalId: string;
  financePeriodId: string;
  idempotencyKey: string;
  correlationId?: string;
  actor: FinanceActor;
  requestId?: string;
  reason?: string;
  effectiveAt?: Date;
}

export interface ClaimedOutboxItem {
  id: string;
  financeEventId: string;
  topic: string;
  payload: Record<string, unknown>;
  attempts: number;
}

interface FinancialEventRow {
  id: string;
  legalEntityId: string;
  eventType: string;
  sourceType: string;
  sourceId: string;
  idempotencyKey: string;
  payloadHash: string;
  payload: Record<string, unknown>;
  correlationId?: string;
  causationId?: string;
  occurredAt: Date;
  effectiveAt: Date;
}

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonicalize(v)]),
    );
  }
  return value;
};

export const canonicalJson = (value: unknown): string => JSON.stringify(canonicalize(value));
export const sha256 = (value: unknown): string => createHash('sha256').update(canonicalJson(value)).digest('hex');

const assertText = (value: string, field: string): void => {
  if (!value.trim()) throw new FinanceCoreError('INVALID_INPUT', `${field} is required`);
};

const assertMoney = (value: number, field: string): void => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new FinanceCoreError('INVALID_MONEY', `${field} must be a non-negative safe integer minor-unit amount`);
  }
};

const normalizeLines = (lines: JournalLineInput[]): Required<JournalLineInput>[] => {
  if (lines.length < 2) throw new FinanceCoreError('INVALID_JOURNAL', 'journal requires at least two lines');
  return lines.map((line, index) => {
    assertText(line.accountCode, `lines[${index}].accountCode`);
    const currency = line.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new FinanceCoreError('INVALID_CURRENCY', `invalid currency at line ${index + 1}`);
    const debitMinor = line.debitMinor ?? 0;
    const creditMinor = line.creditMinor ?? 0;
    assertMoney(debitMinor, `lines[${index}].debitMinor`);
    assertMoney(creditMinor, `lines[${index}].creditMinor`);
    if ((debitMinor > 0) === (creditMinor > 0)) {
      throw new FinanceCoreError('INVALID_JOURNAL_LINE', `line ${index + 1} must contain exactly one positive debit or credit`);
    }
    return {
      accountCode: line.accountCode.trim(),
      currency,
      debitMinor,
      creditMinor,
      dimensions: line.dimensions ?? {},
    };
  });
};

export async function setFinanceLegalEntityContext(tx: Db, legalEntityId: string): Promise<void> {
  await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [legalEntityId]);
}

export async function recordFinancialEvent(
  tx: Db,
  input: FinancialEventInput,
): Promise<{ event: FinancialEventRow; created: boolean }> {
  assertText(input.eventType, 'eventType');
  assertText(input.sourceType, 'sourceType');
  assertText(input.sourceId, 'sourceId');
  assertText(input.idempotencyKey, 'idempotencyKey');
  const payloadHash = sha256(input.payload);
  const inserted = await tx.query<FinancialEventRow>(
    `INSERT INTO finance_events (
       legal_entity_id, event_type, source_type, source_id, idempotency_key,
       payload_hash, payload, correlation_id, causation_id, occurred_at, effective_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)
     ON CONFLICT (legal_entity_id, event_type, idempotency_key) DO NOTHING
     RETURNING id, legal_entity_id, event_type, source_type, source_id, idempotency_key,
       payload_hash, payload, correlation_id, causation_id, occurred_at, effective_at`,
    [
      input.legalEntityId,
      input.eventType,
      input.sourceType,
      input.sourceId,
      input.idempotencyKey,
      payloadHash,
      json(input.payload),
      input.correlationId ?? null,
      input.causationId ?? null,
      input.occurredAt,
      input.effectiveAt,
    ],
  );
  if (inserted.rows[0]) return { event: inserted.rows[0], created: true };

  const existing = (
    await tx.query<FinancialEventRow>(
      `SELECT id, legal_entity_id, event_type, source_type, source_id, idempotency_key,
              payload_hash, payload, correlation_id, causation_id, occurred_at, effective_at
       FROM finance_events
       WHERE legal_entity_id = $1 AND event_type = $2 AND idempotency_key = $3
       FOR UPDATE`,
      [input.legalEntityId, input.eventType, input.idempotencyKey],
    )
  ).rows[0];
  if (!existing) throw new FinanceCoreError('IDEMPOTENCY_LOOKUP_FAILED', 'conflicting financial event could not be loaded');
  if (
    existing.payloadHash !== payloadHash ||
    existing.sourceType !== input.sourceType ||
    existing.sourceId !== input.sourceId ||
    (existing.correlationId ?? null) !== (input.correlationId ?? null) ||
    (existing.causationId ?? null) !== (input.causationId ?? null) ||
    existing.occurredAt.getTime() !== input.occurredAt.getTime() ||
    existing.effectiveAt.getTime() !== input.effectiveAt.getTime()
  ) {
    throw new FinanceCoreError('IDEMPOTENCY_CONFLICT', 'idempotency key already exists with different immutable event data');
  }
  return { event: existing, created: false };
}

export async function writeFinanceAudit(
  tx: Db,
  input: {
    legalEntityId: string;
    actor: FinanceActor;
    action: string;
    entityType: string;
    entityId: string;
    before?: unknown;
    after?: unknown;
    snapshotRef?: string;
    requestId?: string;
    correlationId?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO finance_audit_events (
       legal_entity_id, actor_type, actor_ref, action, entity_type, entity_id,
       before_hash, after_hash, snapshot_ref, request_id, correlation_id, metadata
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
    [
      input.legalEntityId,
      input.actor.type,
      input.actor.ref ?? null,
      input.action,
      input.entityType,
      input.entityId,
      input.before === undefined ? null : sha256(input.before),
      input.after === undefined ? null : sha256(input.after),
      input.snapshotRef ?? null,
      input.requestId ?? null,
      input.correlationId ?? null,
      json(input.metadata ?? {}),
    ],
  );
}

export async function enqueueFinanceOutbox(
  tx: Db,
  input: {
    legalEntityId: string;
    financeEventId: string;
    topic: string;
    payload: Record<string, unknown>;
    dedupeKey: string;
  },
): Promise<string> {
  const row = (
    await tx.query<{ id: string }>(
      `INSERT INTO finance_outbox (legal_entity_id, finance_event_id, topic, payload, dedupe_key)
       VALUES ($1,$2,$3,$4::jsonb,$5)
       ON CONFLICT (legal_entity_id, dedupe_key) DO NOTHING
       RETURNING id`,
      [input.legalEntityId, input.financeEventId, input.topic, json(input.payload), input.dedupeKey],
    )
  ).rows[0];
  if (row) return row.id;

  const existing = (
    await tx.query<{ id: string; financeEventId: string; topic: string; payload: Record<string, unknown> }>(
      `SELECT id, finance_event_id, topic, payload
       FROM finance_outbox
       WHERE legal_entity_id = $1 AND dedupe_key = $2
       FOR UPDATE`,
      [input.legalEntityId, input.dedupeKey],
    )
  ).rows[0];
  if (!existing) throw new FinanceCoreError('OUTBOX_WRITE_FAILED', 'financial outbox row was not created');
  if (
    existing.financeEventId !== input.financeEventId ||
    existing.topic !== input.topic ||
    sha256(existing.payload) !== sha256(input.payload)
  ) {
    throw new FinanceCoreError('OUTBOX_DEDUPE_CONFLICT', 'outbox dedupe key already exists with a different effect');
  }
  return existing.id;
}

async function assertExistingJournalEffectMatches(
  tx: Db,
  input: PostJournalInput,
  lines: Required<JournalLineInput>[],
  topic: string,
  eventId: string,
): Promise<{ journalId: string; outboxId: string }> {
  const journal = (
    await tx.query<{ id: string; financePeriodId: string; memo?: string }>(
      `SELECT id, finance_period_id, memo
       FROM finance_journals
       WHERE legal_entity_id = $1 AND finance_event_id = $2
       FOR UPDATE`,
      [input.event.legalEntityId, eventId],
    )
  ).rows[0];
  if (!journal) throw new FinanceCoreError('IDEMPOTENCY_EFFECT_MISMATCH', 'event already exists without a journal effect');

  const storedLines = (
    await tx.query<{
      lineNo: number;
      accountCode: string;
      currency: string;
      debitMinor: number;
      creditMinor: number;
      dimensions: Record<string, unknown>;
    }>(
      `SELECT line_no, account_code, currency, debit_minor, credit_minor, dimensions
       FROM finance_journal_lines
       WHERE journal_id = $1 AND legal_entity_id = $2
       ORDER BY line_no`,
      [journal.id, input.event.legalEntityId],
    )
  ).rows.map((line) => ({
    accountCode: line.accountCode,
    currency: line.currency,
    debitMinor: line.debitMinor,
    creditMinor: line.creditMinor,
    dimensions: line.dimensions,
  }));

  const outbox = (
    await tx.query<{ id: string; topic: string }>(
      `SELECT id, topic
       FROM finance_outbox
       WHERE legal_entity_id = $1 AND finance_event_id = $2
       ORDER BY seq`,
      [input.event.legalEntityId, eventId],
    )
  ).rows[0];
  if (!outbox) throw new FinanceCoreError('OUTBOX_TRACE_MISSING', 'existing journal has no matching outbox row');

  const requestedEffect = {
    financePeriodId: input.financePeriodId,
    memo: input.memo ?? null,
    topic,
    lines,
  };
  const storedEffect = {
    financePeriodId: journal.financePeriodId,
    memo: journal.memo ?? null,
    topic: outbox.topic,
    lines: storedLines,
  };
  if (sha256(requestedEffect) !== sha256(storedEffect)) {
    throw new FinanceCoreError('IDEMPOTENCY_CONFLICT', 'idempotency key already exists with a different journal effect');
  }
  return { journalId: journal.id, outboxId: outbox.id };
}

export async function postFinancialJournal(input: PostJournalInput): Promise<PostJournalResult> {
  const lines = normalizeLines(input.lines);
  const topic = input.outboxTopic ?? 'finance.journal.posted';
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.event.legalEntityId);
    const { event, created } = await recordFinancialEvent(tx, input.event);
    if (!created) {
      const existing = await assertExistingJournalEffectMatches(tx, input, lines, topic, event.id);
      return { eventId: event.id, journalId: existing.journalId, outboxId: existing.outboxId, duplicate: true };
    }

    const draft = (
      await tx.query<{ id: string }>(
        `INSERT INTO finance_journals (legal_entity_id, finance_event_id, finance_period_id, memo)
         VALUES ($1,$2,$3,$4) RETURNING id`,
        [input.event.legalEntityId, event.id, input.financePeriodId, input.memo ?? null],
      )
    ).rows[0];
    if (!draft) throw new FinanceCoreError('JOURNAL_CREATE_FAILED', 'journal draft was not created');

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!;
      await tx.query(
        `INSERT INTO finance_journal_lines (
           journal_id, legal_entity_id, line_no, account_code, currency, debit_minor, credit_minor, dimensions
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [draft.id, input.event.legalEntityId, index + 1, line.accountCode, line.currency, line.debitMinor, line.creditMinor, json(line.dimensions)],
      );
    }

    await tx.query("UPDATE finance_journals SET status = 'POSTED' WHERE id = $1 AND legal_entity_id = $2", [draft.id, input.event.legalEntityId]);

    await writeFinanceAudit(tx, {
      legalEntityId: input.event.legalEntityId,
      actor: input.actor,
      action: 'FINANCE.JOURNAL.POSTED',
      entityType: 'FINANCE_JOURNAL',
      entityId: draft.id,
      after: { financeEventId: event.id, financePeriodId: input.financePeriodId, lines },
      requestId: input.requestId,
      correlationId: input.event.correlationId,
      metadata: { eventType: input.event.eventType },
    });

    const outboxId = await enqueueFinanceOutbox(tx, {
      legalEntityId: input.event.legalEntityId,
      financeEventId: event.id,
      topic,
      payload: { eventId: event.id, journalId: draft.id, legalEntityId: input.event.legalEntityId },
      dedupeKey: `${topic}:${event.id}`,
    });
    return { eventId: event.id, journalId: draft.id, outboxId, duplicate: false };
  });
}

export async function reversePostedJournal(input: ReverseJournalInput): Promise<PostJournalResult> {
  const effectiveAt = input.effectiveAt ?? new Date();
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const original = (
      await tx.query<{ id: string; status: string; reversalOfJournalId?: string }>(
        `SELECT id, status, reversal_of_journal_id
         FROM finance_journals
         WHERE id = $1 AND legal_entity_id = $2 FOR UPDATE`,
        [input.originalJournalId, input.legalEntityId],
      )
    ).rows[0];
    if (!original || original.status !== 'POSTED') throw new FinanceCoreError('REVERSAL_TARGET_INVALID', 'original journal must be POSTED');
    if (original.reversalOfJournalId) throw new FinanceCoreError('REVERSAL_OF_REVERSAL_BLOCKED', 'FIS-01 does not reverse a reversal journal');

    const eventInput: FinancialEventInput = {
      legalEntityId: input.legalEntityId,
      eventType: 'FIS01.JOURNAL_REVERSAL',
      sourceType: 'FINANCE_JOURNAL',
      sourceId: input.originalJournalId,
      idempotencyKey: input.idempotencyKey,
      payload: { originalJournalId: input.originalJournalId, reason: input.reason ?? null },
      correlationId: input.correlationId,
      occurredAt: effectiveAt,
      effectiveAt,
    };
    const { event, created } = await recordFinancialEvent(tx, eventInput);
    if (!created) {
      const existing = (
        await tx.query<{ id: string }>(
          'SELECT id FROM finance_journals WHERE legal_entity_id = $1 AND finance_event_id = $2',
          [input.legalEntityId, event.id],
        )
      ).rows[0];
      const outbox = (
        await tx.query<{ id: string }>(
          'SELECT id FROM finance_outbox WHERE legal_entity_id = $1 AND finance_event_id = $2 AND topic = $3',
          [input.legalEntityId, event.id, 'finance.journal.reversed'],
        )
      ).rows[0];
      if (!existing || !outbox) throw new FinanceCoreError('IDEMPOTENCY_EFFECT_MISMATCH', 'reversal event exists without complete effect');
      return { eventId: event.id, journalId: existing.id, outboxId: outbox.id, duplicate: true };
    }

    const draft = (
      await tx.query<{ id: string }>(
        `INSERT INTO finance_journals (
           legal_entity_id, finance_event_id, finance_period_id, memo, reversal_of_journal_id
         ) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [input.legalEntityId, event.id, input.financePeriodId, input.reason ?? 'Exact reversal', input.originalJournalId],
      )
    ).rows[0];
    if (!draft) throw new FinanceCoreError('JOURNAL_CREATE_FAILED', 'reversal journal draft was not created');

    const lines = (
      await tx.query<{
        lineNo: number;
        accountCode: string;
        currency: string;
        debitMinor: number;
        creditMinor: number;
        dimensions: Record<string, unknown>;
      }>(
        `SELECT line_no, account_code, currency, debit_minor, credit_minor, dimensions
         FROM finance_journal_lines
         WHERE journal_id = $1 AND legal_entity_id = $2 ORDER BY line_no`,
        [input.originalJournalId, input.legalEntityId],
      )
    ).rows;
    for (const line of lines) {
      await tx.query(
        `INSERT INTO finance_journal_lines (
           journal_id, legal_entity_id, line_no, account_code, currency, debit_minor, credit_minor, dimensions
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [draft.id, input.legalEntityId, line.lineNo, line.accountCode, line.currency, line.creditMinor, line.debitMinor, json(line.dimensions)],
      );
    }

    await tx.query("UPDATE finance_journals SET status = 'POSTED' WHERE id = $1 AND legal_entity_id = $2", [draft.id, input.legalEntityId]);
    await writeFinanceAudit(tx, {
      legalEntityId: input.legalEntityId,
      actor: input.actor,
      action: 'FINANCE.JOURNAL.REVERSED',
      entityType: 'FINANCE_JOURNAL',
      entityId: draft.id,
      after: { originalJournalId: input.originalJournalId, financeEventId: event.id },
      requestId: input.requestId,
      correlationId: input.correlationId,
    });
    const outboxId = await enqueueFinanceOutbox(tx, {
      legalEntityId: input.legalEntityId,
      financeEventId: event.id,
      topic: 'finance.journal.reversed',
      payload: { eventId: event.id, journalId: draft.id, originalJournalId: input.originalJournalId, legalEntityId: input.legalEntityId },
      dedupeKey: `finance.journal.reversed:${event.id}`,
    });
    return { eventId: event.id, journalId: draft.id, outboxId, duplicate: false };
  });
}

export async function claimFinancialOutbox(
  legalEntityId: string,
  batchSize = 10,
  leaseSeconds = 300,
): Promise<ClaimedOutboxItem[]> {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) throw new FinanceCoreError('INVALID_BATCH_SIZE', 'batchSize must be 1..100');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, legalEntityId);
    return (
      await tx.query<ClaimedOutboxItem>(
        `UPDATE finance_outbox
         SET status = 'PROCESSING', attempts = attempts + 1,
             lease_until = now() + make_interval(secs => $3)
         WHERE id IN (
           SELECT id FROM finance_outbox
           WHERE legal_entity_id = $1
             AND (
               (status IN ('PENDING','FAILED') AND available_at <= now()) OR
               (status = 'PROCESSING' AND lease_until <= now())
             )
           ORDER BY seq
           LIMIT $2
           FOR UPDATE SKIP LOCKED
         )
         RETURNING id, finance_event_id, topic, payload, attempts`,
        [legalEntityId, batchSize, leaseSeconds],
      )
    ).rows;
  });
}

export async function markFinancialOutboxPublished(legalEntityId: string, outboxId: string): Promise<void> {
  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, legalEntityId);
    const result = await tx.query(
      `UPDATE finance_outbox SET status = 'PUBLISHED', published_at = now(), lease_until = NULL, last_error = NULL
       WHERE id = $1 AND legal_entity_id = $2 AND status = 'PROCESSING'`,
      [outboxId, legalEntityId],
    );
    if (result.rowCount !== 1) throw new FinanceCoreError('OUTBOX_STATE_CONFLICT', 'outbox row is not PROCESSING');
  });
}

export async function markFinancialOutboxFailed(
  legalEntityId: string,
  outboxId: string,
  error: string,
  retryDelaySeconds = 0,
  dead = false,
): Promise<void> {
  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, legalEntityId);
    const result = await tx.query(
      `UPDATE finance_outbox
       SET status = $3, available_at = now() + make_interval(secs => $4), lease_until = NULL, last_error = $5
       WHERE id = $1 AND legal_entity_id = $2 AND status = 'PROCESSING'`,
      [outboxId, legalEntityId, dead ? 'DEAD' : 'FAILED', retryDelaySeconds, error.slice(0, 500)],
    );
    if (result.rowCount !== 1) throw new FinanceCoreError('OUTBOX_STATE_CONFLICT', 'outbox row is not PROCESSING');
  });
}

export async function getFinancialTrace(
  legalEntityId: string,
  eventId: string,
): Promise<{ eventId: string; journalId?: string; outboxIds: string[] }> {
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, legalEntityId);
    const event = (await tx.query<{ id: string }>('SELECT id FROM finance_events WHERE id = $1 AND legal_entity_id = $2', [eventId, legalEntityId])).rows[0];
    if (!event) throw new FinanceCoreError('EVENT_NOT_FOUND', 'financial event not found in legal entity scope');
    const journal = (await tx.query<{ id: string }>('SELECT id FROM finance_journals WHERE finance_event_id = $1 AND legal_entity_id = $2', [eventId, legalEntityId])).rows[0];
    const outbox = (await tx.query<{ id: string }>('SELECT id FROM finance_outbox WHERE finance_event_id = $1 AND legal_entity_id = $2 ORDER BY seq', [eventId, legalEntityId])).rows;
    return { eventId, journalId: journal?.id, outboxIds: outbox.map((row) => row.id) };
  });
}

// Exported for test/seed orchestration. Production callers should use the scoped
// service methods above rather than the unscoped pooled Db directly.
export { db };

