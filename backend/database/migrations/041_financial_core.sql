-- FIS-01 Financial Core Neutral Kernel.
-- Scope is deliberately policy-neutral. No booking, subsidy, settlement, payout,
-- revenue-recognition or real-money semantics are encoded here.

CREATE TABLE finance_legal_entities (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_ref   text NOT NULL UNIQUE CHECK (length(entity_ref) BETWEEN 1 AND 120),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 200),
  status       text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE finance_periods (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  period_key      text NOT NULL CHECK (length(period_key) BETWEEN 1 AND 80),
  starts_on       date NOT NULL,
  ends_on         date NOT NULL,
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSING','CLOSED')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_period_dates CHECK (starts_on <= ends_on),
  CONSTRAINT finance_period_entity_key UNIQUE (legal_entity_id, period_key),
  CONSTRAINT finance_period_id_entity UNIQUE (id, legal_entity_id)
);

CREATE TABLE finance_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  event_type      text NOT NULL CHECK (length(event_type) BETWEEN 1 AND 120),
  source_type     text NOT NULL CHECK (length(source_type) BETWEEN 1 AND 120),
  source_id       text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 200),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  payload_hash    char(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  payload         jsonb NOT NULL DEFAULT '{}',
  correlation_id  text,
  causation_id    uuid,
  occurred_at     timestamptz NOT NULL,
  effective_at    timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_event_causation_fk FOREIGN KEY (causation_id, legal_entity_id)
    REFERENCES finance_events(id, legal_entity_id),
  CONSTRAINT finance_event_idempotency UNIQUE (legal_entity_id, event_type, idempotency_key),
  CONSTRAINT finance_event_id_entity UNIQUE (id, legal_entity_id)
);
CREATE INDEX finance_events_source ON finance_events (legal_entity_id, source_type, source_id);
CREATE INDEX finance_events_correlation ON finance_events (legal_entity_id, correlation_id) WHERE correlation_id IS NOT NULL;

CREATE TABLE finance_journals (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id        uuid NOT NULL REFERENCES finance_legal_entities(id),
  finance_event_id       uuid NOT NULL,
  finance_period_id      uuid NOT NULL,
  status                 text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED')),
  memo                   text,
  reversal_of_journal_id uuid,
  created_at             timestamptz NOT NULL DEFAULT now(),
  posted_at              timestamptz,
  CONSTRAINT finance_journal_event_fk FOREIGN KEY (finance_event_id, legal_entity_id)
    REFERENCES finance_events(id, legal_entity_id),
  CONSTRAINT finance_journal_period_fk FOREIGN KEY (finance_period_id, legal_entity_id)
    REFERENCES finance_periods(id, legal_entity_id),
  CONSTRAINT finance_journal_reversal_fk FOREIGN KEY (reversal_of_journal_id, legal_entity_id)
    REFERENCES finance_journals(id, legal_entity_id),
  CONSTRAINT finance_journal_event_once UNIQUE (finance_event_id),
  CONSTRAINT finance_journal_reversal_once UNIQUE (reversal_of_journal_id),
  CONSTRAINT finance_journal_id_entity UNIQUE (id, legal_entity_id),
  CONSTRAINT finance_journal_posted_timestamp CHECK (
    (status = 'DRAFT' AND posted_at IS NULL) OR
    (status = 'POSTED' AND posted_at IS NOT NULL)
  )
);
CREATE INDEX finance_journals_entity_period ON finance_journals (legal_entity_id, finance_period_id, created_at);

CREATE TABLE finance_journal_lines (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id      uuid NOT NULL,
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  line_no         integer NOT NULL CHECK (line_no > 0),
  account_code    text NOT NULL CHECK (length(account_code) BETWEEN 1 AND 120),
  currency        text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  debit_minor     bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor    bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  dimensions      jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_line_journal_fk FOREIGN KEY (journal_id, legal_entity_id)
    REFERENCES finance_journals(id, legal_entity_id) ON DELETE CASCADE,
  CONSTRAINT finance_line_one_side CHECK (
    (debit_minor > 0 AND credit_minor = 0) OR
    (credit_minor > 0 AND debit_minor = 0)
  ),
  CONSTRAINT finance_line_number UNIQUE (journal_id, line_no)
);
CREATE INDEX finance_journal_lines_entity ON finance_journal_lines (legal_entity_id, journal_id, line_no);

CREATE TABLE finance_audit_events (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  actor_type      text NOT NULL CHECK (length(actor_type) BETWEEN 1 AND 80),
  actor_ref       text,
  action          text NOT NULL CHECK (length(action) BETWEEN 1 AND 160),
  entity_type     text NOT NULL CHECK (length(entity_type) BETWEEN 1 AND 120),
  entity_id       text NOT NULL CHECK (length(entity_id) BETWEEN 1 AND 200),
  before_hash     char(64),
  after_hash      char(64),
  snapshot_ref    text,
  request_id      text,
  correlation_id  text,
  metadata        jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_audit_before_hash CHECK (before_hash IS NULL OR before_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT finance_audit_after_hash CHECK (after_hash IS NULL OR after_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX finance_audit_entity ON finance_audit_events (legal_entity_id, entity_type, entity_id, id DESC);
CREATE INDEX finance_audit_correlation ON finance_audit_events (legal_entity_id, correlation_id, id DESC) WHERE correlation_id IS NOT NULL;

CREATE TABLE finance_outbox (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq              bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  legal_entity_id  uuid NOT NULL REFERENCES finance_legal_entities(id),
  finance_event_id uuid NOT NULL,
  topic            text NOT NULL CHECK (length(topic) BETWEEN 1 AND 160),
  payload          jsonb NOT NULL DEFAULT '{}',
  status           text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','PUBLISHED','FAILED','DEAD')),
  attempts         integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at     timestamptz NOT NULL DEFAULT now(),
  lease_until      timestamptz,
  last_error       text,
  dedupe_key       text NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 240),
  created_at       timestamptz NOT NULL DEFAULT now(),
  published_at     timestamptz,
  CONSTRAINT finance_outbox_event_fk FOREIGN KEY (finance_event_id, legal_entity_id)
    REFERENCES finance_events(id, legal_entity_id),
  CONSTRAINT finance_outbox_event_topic UNIQUE (finance_event_id, topic),
  CONSTRAINT finance_outbox_entity_dedupe UNIQUE (legal_entity_id, dedupe_key)
);
CREATE INDEX finance_outbox_due ON finance_outbox (legal_entity_id, available_at, seq)
  WHERE status IN ('PENDING','FAILED','PROCESSING');

-- Generic immutable-row helper for append-only finance artifacts.
CREATE OR REPLACE FUNCTION finance_reject_update_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is immutable', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER finance_events_immutable
BEFORE UPDATE OR DELETE ON finance_events
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();

CREATE TRIGGER finance_audit_immutable
BEFORE UPDATE OR DELETE ON finance_audit_events
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();

-- CLOSED is a safe shell state in FIS-01. Reopen/correction policy remains OQ-20
-- and is intentionally not implemented here.
CREATE OR REPLACE FUNCTION finance_guard_closed_period()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'CLOSED' THEN
      RAISE EXCEPTION 'CLOSED finance period is immutable in FIS-01 shell' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'CLOSED' THEN
    RAISE EXCEPTION 'CLOSED finance period is immutable in FIS-01 shell' USING ERRCODE = '55000';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_period_closed_guard
BEFORE UPDATE OR DELETE ON finance_periods
FOR EACH ROW EXECUTE FUNCTION finance_guard_closed_period();

-- Lines can only be created/changed while their journal is DRAFT.
CREATE OR REPLACE FUNCTION finance_guard_journal_line_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
  v_journal_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_journal_id := OLD.journal_id;
  ELSE
    v_journal_id := NEW.journal_id;
  END IF;
  SELECT status INTO v_status FROM finance_journals WHERE id = v_journal_id FOR UPDATE;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'finance journal % does not exist', v_journal_id USING ERRCODE = '23503';
  END IF;
  IF v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'POSTED journal lines are immutable' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_journal_lines_mutation_guard
BEFORE INSERT OR UPDATE OR DELETE ON finance_journal_lines
FOR EACH ROW EXECUTE FUNCTION finance_guard_journal_line_mutation();

-- A POSTED journal itself cannot be changed or deleted. DRAFT -> POSTED is the
-- only posting transition used by FIS-01.
CREATE OR REPLACE FUNCTION finance_guard_journal_header_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'POSTED' THEN
      RAISE EXCEPTION 'POSTED journal is immutable' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'POSTED' THEN
    RAISE EXCEPTION 'POSTED journal is immutable' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_journal_header_mutation_guard
BEFORE UPDATE OR DELETE ON finance_journals
FOR EACH ROW EXECUTE FUNCTION finance_guard_journal_header_mutation();

-- Validate balance, period state and exact reversal at the point the journal
-- becomes POSTED. This makes balance enforcement independent of service code.
CREATE OR REPLACE FUNCTION finance_validate_journal_posting()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_period_status text;
  v_original_status text;
  v_original_reversal uuid;
  v_line_count integer;
  v_original_count integer;
BEGIN
  IF NEW.status <> 'POSTED' OR OLD.status = 'POSTED' THEN
    RETURN NEW;
  END IF;

  SELECT status INTO v_period_status
  FROM finance_periods
  WHERE id = NEW.finance_period_id AND legal_entity_id = NEW.legal_entity_id
  FOR SHARE;
  IF v_period_status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'journal can only be posted to an OPEN finance period' USING ERRCODE = '55000';
  END IF;

  SELECT count(*) INTO v_line_count FROM finance_journal_lines WHERE journal_id = NEW.id;
  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'posted journal requires at least two lines' USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM finance_journal_lines
    WHERE journal_id = NEW.id
    GROUP BY currency
    HAVING sum(debit_minor) <> sum(credit_minor)
  ) THEN
    RAISE EXCEPTION 'journal debit and credit must balance by currency' USING ERRCODE = '23514';
  END IF;

  IF NEW.reversal_of_journal_id IS NOT NULL THEN
    SELECT status, reversal_of_journal_id INTO v_original_status, v_original_reversal
    FROM finance_journals
    WHERE id = NEW.reversal_of_journal_id AND legal_entity_id = NEW.legal_entity_id;
    IF v_original_status IS DISTINCT FROM 'POSTED' THEN
      RAISE EXCEPTION 'reversal target must be a POSTED journal in the same legal entity' USING ERRCODE = '55000';
    END IF;
    IF v_original_reversal IS NOT NULL THEN
      RAISE EXCEPTION 'FIS-01 does not reverse a reversal journal' USING ERRCODE = '55000';
    END IF;

    SELECT count(*) INTO v_original_count FROM finance_journal_lines WHERE journal_id = NEW.reversal_of_journal_id;
    IF v_original_count <> v_line_count OR EXISTS (
      SELECT 1
      FROM finance_journal_lines original
      LEFT JOIN finance_journal_lines reversal
        ON reversal.journal_id = NEW.id AND reversal.line_no = original.line_no
      WHERE original.journal_id = NEW.reversal_of_journal_id
        AND (
          reversal.id IS NULL OR
          reversal.account_code <> original.account_code OR
          reversal.currency <> original.currency OR
          reversal.debit_minor <> original.credit_minor OR
          reversal.credit_minor <> original.debit_minor OR
          reversal.dimensions <> original.dimensions
        )
    ) THEN
      RAISE EXCEPTION 'reversal journal must exactly reverse original lines' USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.posted_at := COALESCE(NEW.posted_at, now());
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_journal_posting_validation
BEFORE UPDATE OF status ON finance_journals
FOR EACH ROW EXECUTE FUNCTION finance_validate_journal_posting();

-- RLS context. Services set this with set_config(..., true) inside a DB transaction.
CREATE OR REPLACE FUNCTION finance_current_legal_entity_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.finance_legal_entity_id', true), '')::uuid
$$;

ALTER TABLE finance_legal_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_legal_entities FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_periods FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_events FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_journals FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_journal_lines FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_audit_events FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_outbox FORCE ROW LEVEL SECURITY;

CREATE POLICY finance_legal_entities_scope ON finance_legal_entities
  USING (id = finance_current_legal_entity_id())
  WITH CHECK (id = finance_current_legal_entity_id());
CREATE POLICY finance_periods_scope ON finance_periods
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_events_scope ON finance_events
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_journals_scope ON finance_journals
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_journal_lines_scope ON finance_journal_lines
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_audit_scope ON finance_audit_events
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_outbox_scope ON finance_outbox
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());

REVOKE ALL ON finance_legal_entities, finance_periods, finance_events, finance_journals,
  finance_journal_lines, finance_audit_events, finance_outbox FROM PUBLIC;

