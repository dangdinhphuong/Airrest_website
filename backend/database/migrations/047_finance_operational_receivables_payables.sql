-- AIRREST Finance MVP operational receivable/payable cases.
-- Concrete debt tracking only. No GL/revenue recognition or automatic AR/AP netting.
CREATE TABLE finance_operational_debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  direction text NOT NULL CHECK (direction IN ('RECEIVABLE','PAYABLE')),
  counterparty_type text NOT NULL CHECK (counterparty_type IN ('PAYER','AIRPORT','HOTEL')),
  counterparty_ref text NOT NULL CHECK (length(counterparty_ref) BETWEEN 1 AND 200),
  source_type text NOT NULL CHECK (length(source_type) BETWEEN 1 AND 120),
  source_ref text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 200),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  expected_minor bigint NOT NULL CHECK (expected_minor > 0),
  confirmed_minor bigint NOT NULL DEFAULT 0 CHECK (confirmed_minor >= 0 AND confirmed_minor <= expected_minor),
  settled_minor bigint NOT NULL DEFAULT 0 CHECK (settled_minor >= 0 AND settled_minor <= confirmed_minor),
  funding_verified_minor bigint NOT NULL DEFAULT 0 CHECK (funding_verified_minor >= 0),
  debt_state text NOT NULL DEFAULT 'EXPECTED' CHECK (debt_state IN ('EXPECTED','CONFIRMED','CANCELLED')),
  collection_status text NOT NULL DEFAULT 'OPEN' CHECK (collection_status IN ('OPEN','PARTIAL','SETTLED')),
  direct_collection boolean NOT NULL DEFAULT false,
  airrest_liability_explicit boolean NOT NULL DEFAULT false,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  payload_hash char(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_operational_debt_idempotency UNIQUE (legal_entity_id, idempotency_key),
  CONSTRAINT finance_operational_debt_source UNIQUE (legal_entity_id, direction, counterparty_type, counterparty_ref, source_type, source_ref),
  CONSTRAINT finance_operational_debt_id_entity UNIQUE (id, legal_entity_id),
  CONSTRAINT finance_operational_debt_state_amount CHECK (
    (debt_state = 'EXPECTED' AND confirmed_minor = 0 AND settled_minor = 0) OR
    (debt_state = 'CONFIRMED' AND confirmed_minor > 0) OR
    (debt_state = 'CANCELLED' AND settled_minor = 0)
  ),
  CONSTRAINT finance_operational_debt_collection CHECK (
    (collection_status = 'OPEN' AND settled_minor = 0) OR
    (collection_status = 'PARTIAL' AND settled_minor > 0 AND settled_minor < confirmed_minor) OR
    (collection_status = 'SETTLED' AND confirmed_minor > 0 AND settled_minor = confirmed_minor)
  ),
  CONSTRAINT finance_direct_collection_liability CHECK (
    NOT direct_collection OR direction = 'RECEIVABLE' OR airrest_liability_explicit
  )
);
CREATE INDEX finance_operational_debts_counterparty ON finance_operational_debts
  (legal_entity_id, counterparty_type, counterparty_ref, direction, debt_state, collection_status);

ALTER TABLE finance_operational_debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_operational_debts FORCE ROW LEVEL SECURITY;
CREATE POLICY finance_operational_debts_scope ON finance_operational_debts
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
REVOKE ALL ON finance_operational_debts FROM PUBLIC;
