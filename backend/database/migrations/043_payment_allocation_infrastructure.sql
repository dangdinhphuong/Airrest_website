-- FIS-02 Payment Allocation Infrastructure.
-- Policy-neutral infrastructure only. No production custody, fee, recognition,
-- payout, refund, Direct Collection or business-liability semantics are encoded.

CREATE TABLE finance_cash_transactions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id   uuid NOT NULL REFERENCES finance_legal_entities(id),
  flow_direction    text NOT NULL CHECK (flow_direction IN ('INCOMING','OUTGOING')),
  source_type       text NOT NULL CHECK (length(source_type) BETWEEN 1 AND 120),
  source_ref        text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 200),
  external_reference text,
  currency          text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount_minor      bigint NOT NULL CHECK (amount_minor > 0),
  occurred_at       timestamptz NOT NULL,
  value_at          timestamptz,
  idempotency_key   text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  payload_hash      char(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  metadata          jsonb NOT NULL DEFAULT '{}',
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_cash_tx_idempotency UNIQUE (legal_entity_id, idempotency_key),
  CONSTRAINT finance_cash_tx_id_entity UNIQUE (id, legal_entity_id)
);
CREATE INDEX finance_cash_tx_source ON finance_cash_transactions (legal_entity_id, source_type, source_ref);
CREATE INDEX finance_cash_tx_external_ref ON finance_cash_transactions (legal_entity_id, external_reference)
  WHERE external_reference IS NOT NULL;

CREATE TABLE finance_allocation_buckets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id   uuid NOT NULL REFERENCES finance_legal_entities(id),
  bucket_ref        text NOT NULL CHECK (length(bucket_ref) BETWEEN 1 AND 200),
  bucket_kind       text NOT NULL DEFAULT 'RESERVATION' CHECK (bucket_kind IN ('RESERVATION','REFERENCE')),
  currency          text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  capacity_minor    bigint CHECK (capacity_minor IS NULL OR capacity_minor > 0),
  idempotency_key   text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  metadata          jsonb NOT NULL DEFAULT '{}',
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_allocation_bucket_ref UNIQUE (legal_entity_id, bucket_ref),
  CONSTRAINT finance_allocation_bucket_idempotency UNIQUE (legal_entity_id, idempotency_key),
  CONSTRAINT finance_allocation_bucket_id_entity UNIQUE (id, legal_entity_id)
);

CREATE TABLE finance_payment_allocations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id     uuid NOT NULL REFERENCES finance_legal_entities(id),
  cash_transaction_id uuid NOT NULL,
  bucket_id           uuid NOT NULL,
  amount_minor        bigint NOT NULL CHECK (amount_minor > 0),
  currency            text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  idempotency_key     text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  metadata            jsonb NOT NULL DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_allocation_cash_fk FOREIGN KEY (cash_transaction_id, legal_entity_id)
    REFERENCES finance_cash_transactions(id, legal_entity_id),
  CONSTRAINT finance_allocation_bucket_fk FOREIGN KEY (bucket_id, legal_entity_id)
    REFERENCES finance_allocation_buckets(id, legal_entity_id),
  CONSTRAINT finance_payment_allocation_idempotency UNIQUE (legal_entity_id, idempotency_key),
  CONSTRAINT finance_payment_allocation_pair UNIQUE (cash_transaction_id, bucket_id, idempotency_key)
);
CREATE INDEX finance_payment_allocations_cash ON finance_payment_allocations (legal_entity_id, cash_transaction_id, created_at);
CREATE INDEX finance_payment_allocations_bucket ON finance_payment_allocations (legal_entity_id, bucket_id, created_at);

CREATE TABLE finance_unmatched_cash_queue (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id     uuid NOT NULL REFERENCES finance_legal_entities(id),
  cash_transaction_id uuid NOT NULL,
  unmatched_minor     bigint NOT NULL CHECK (unmatched_minor >= 0),
  currency            text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status              text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLAIMED','RESOLVED')),
  reason_code         text NOT NULL CHECK (length(reason_code) BETWEEN 1 AND 120),
  lease_until         timestamptz,
  claim_token         uuid,
  resolved_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_unmatched_cash_fk FOREIGN KEY (cash_transaction_id, legal_entity_id)
    REFERENCES finance_cash_transactions(id, legal_entity_id),
  CONSTRAINT finance_unmatched_cash_unique UNIQUE (cash_transaction_id),
  CONSTRAINT finance_unmatched_claim_state CHECK (
    (status = 'OPEN' AND lease_until IS NULL AND claim_token IS NULL AND resolved_at IS NULL) OR
    (status = 'CLAIMED' AND lease_until IS NOT NULL AND claim_token IS NOT NULL AND resolved_at IS NULL) OR
    (status = 'RESOLVED' AND lease_until IS NULL AND claim_token IS NULL AND resolved_at IS NOT NULL)
  )
);
CREATE INDEX finance_unmatched_cash_open ON finance_unmatched_cash_queue (legal_entity_id, created_at, id)
  WHERE status IN ('OPEN','CLAIMED');

CREATE OR REPLACE FUNCTION finance_validate_payment_allocation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_tx_currency text;
  v_tx_amount bigint;
  v_bucket_currency text;
  v_bucket_capacity bigint;
  v_allocated_tx bigint;
  v_allocated_bucket bigint;
BEGIN
  SELECT currency, amount_minor INTO v_tx_currency, v_tx_amount
  FROM finance_cash_transactions
  WHERE id = NEW.cash_transaction_id AND legal_entity_id = NEW.legal_entity_id
  FOR UPDATE;
  IF v_tx_currency IS NULL THEN
    RAISE EXCEPTION 'cash transaction does not exist in legal entity' USING ERRCODE = '23503';
  END IF;

  SELECT currency, capacity_minor INTO v_bucket_currency, v_bucket_capacity
  FROM finance_allocation_buckets
  WHERE id = NEW.bucket_id AND legal_entity_id = NEW.legal_entity_id
  FOR UPDATE;
  IF v_bucket_currency IS NULL THEN
    RAISE EXCEPTION 'allocation bucket does not exist in legal entity' USING ERRCODE = '23503';
  END IF;
  IF NEW.currency <> v_tx_currency OR NEW.currency <> v_bucket_currency THEN
    RAISE EXCEPTION 'allocation currency must equal cash transaction and bucket currency' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(sum(amount_minor), 0) INTO v_allocated_tx
  FROM finance_payment_allocations
  WHERE cash_transaction_id = NEW.cash_transaction_id;
  IF v_allocated_tx + NEW.amount_minor > v_tx_amount THEN
    RAISE EXCEPTION 'allocation exceeds cash transaction amount' USING ERRCODE = '23514';
  END IF;

  IF v_bucket_capacity IS NOT NULL THEN
    SELECT COALESCE(sum(amount_minor), 0) INTO v_allocated_bucket
    FROM finance_payment_allocations
    WHERE bucket_id = NEW.bucket_id;
    IF v_allocated_bucket + NEW.amount_minor > v_bucket_capacity THEN
      RAISE EXCEPTION 'allocation exceeds bucket capacity' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_payment_allocation_validation
BEFORE INSERT ON finance_payment_allocations
FOR EACH ROW EXECUTE FUNCTION finance_validate_payment_allocation();

CREATE TRIGGER finance_cash_transactions_immutable
BEFORE UPDATE OR DELETE ON finance_cash_transactions
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();
CREATE TRIGGER finance_allocation_buckets_immutable
BEFORE UPDATE OR DELETE ON finance_allocation_buckets
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();
CREATE TRIGGER finance_payment_allocations_immutable
BEFORE UPDATE OR DELETE ON finance_payment_allocations
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();

ALTER TABLE finance_cash_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_cash_transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_allocation_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_allocation_buckets FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_payment_allocations FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_unmatched_cash_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_unmatched_cash_queue FORCE ROW LEVEL SECURITY;

CREATE POLICY finance_cash_transactions_scope ON finance_cash_transactions
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_allocation_buckets_scope ON finance_allocation_buckets
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_payment_allocations_scope ON finance_payment_allocations
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_unmatched_cash_queue_scope ON finance_unmatched_cash_queue
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());

REVOKE ALL ON finance_cash_transactions, finance_allocation_buckets,
  finance_payment_allocations, finance_unmatched_cash_queue FROM PUBLIC;


