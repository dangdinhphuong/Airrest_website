-- P6 MVP settlement support for use cases 4-5.
-- Stores payout requests, scheduled fallback metadata, due-date/cutoff rules,
-- manual reconciliation workflow metadata, audit linkage and idempotency only.
-- No bank execution, AR/AP recognition, GL, netting, forecasting or policy resolution.

CREATE TABLE finance_payout_timing_rules (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id    uuid NOT NULL REFERENCES finance_legal_entities(id),
  rule_ref           text NOT NULL CHECK (length(rule_ref) BETWEEN 1 AND 160),
  use_case           text NOT NULL CHECK (use_case IN ('HOTEL_PAYOUT','PAYER_COLLECTION')),
  timezone           text NOT NULL CHECK (length(timezone) BETWEEN 1 AND 80),
  cutoff_local_time  time NOT NULL,
  due_days           integer NOT NULL DEFAULT 0 CHECK (due_days BETWEEN 0 AND 365),
  effective_from     timestamptz NOT NULL,
  effective_to       timestamptz,
  rule_metadata      jsonb NOT NULL DEFAULT '{}',
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_payout_timing_rule_dates CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT finance_payout_timing_rule_ref UNIQUE (legal_entity_id, rule_ref),
  CONSTRAINT finance_payout_timing_rule_id_entity UNIQUE (id, legal_entity_id)
);
CREATE INDEX finance_payout_timing_rules_effective
  ON finance_payout_timing_rules (legal_entity_id, use_case, effective_from, effective_to);

CREATE TABLE finance_payout_schedule_configs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id     uuid NOT NULL REFERENCES finance_legal_entities(id),
  schedule_ref        text NOT NULL CHECK (length(schedule_ref) BETWEEN 1 AND 160),
  hotel_ref           text NOT NULL CHECK (length(hotel_ref) BETWEEN 1 AND 200),
  timezone            text NOT NULL CHECK (length(timezone) BETWEEN 1 AND 80),
  cadence             text NOT NULL CHECK (cadence IN ('DAILY','WEEKLY')),
  weekday_iso         integer CHECK (weekday_iso IS NULL OR weekday_iso BETWEEN 1 AND 7),
  local_time          time NOT NULL,
  enabled             boolean NOT NULL DEFAULT true,
  timing_rule_id      uuid,
  metadata            jsonb NOT NULL DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_payout_schedule_weekday CHECK (
    (cadence = 'DAILY' AND weekday_iso IS NULL) OR
    (cadence = 'WEEKLY' AND weekday_iso IS NOT NULL)
  ),
  CONSTRAINT finance_payout_schedule_ref UNIQUE (legal_entity_id, schedule_ref),
  CONSTRAINT finance_payout_schedule_id_entity UNIQUE (id, legal_entity_id),
  CONSTRAINT finance_payout_schedule_timing_rule_fk FOREIGN KEY (timing_rule_id, legal_entity_id)
    REFERENCES finance_payout_timing_rules(id, legal_entity_id)
);

CREATE TABLE finance_payout_requests (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id     uuid NOT NULL REFERENCES finance_legal_entities(id),
  request_ref         text NOT NULL CHECK (length(request_ref) BETWEEN 1 AND 200),
  hotel_ref           text NOT NULL CHECK (length(hotel_ref) BETWEEN 1 AND 200),
  source_type         text NOT NULL CHECK (length(source_type) BETWEEN 1 AND 120),
  source_ref          text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 240),
  trigger_type        text NOT NULL CHECK (trigger_type IN ('ON_DEMAND','SCHEDULED_FALLBACK')),
  requested_at        timestamptz NOT NULL,
  due_at              timestamptz,
  cutoff_at           timestamptz,
  schedule_config_id  uuid,
  scheduled_for       timestamptz,
  state               text NOT NULL DEFAULT 'REQUESTED' CHECK (state IN ('REQUESTED','MANUAL_REVIEW','CANCELLED')),
  idempotency_key     text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  payload_hash        char(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  metadata            jsonb NOT NULL DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_payout_request_schedule_shape CHECK (
    (trigger_type = 'ON_DEMAND' AND schedule_config_id IS NULL AND scheduled_for IS NULL) OR
    (trigger_type = 'SCHEDULED_FALLBACK' AND schedule_config_id IS NOT NULL AND scheduled_for IS NOT NULL)
  ),
  CONSTRAINT finance_payout_request_idempotency UNIQUE (legal_entity_id, idempotency_key),
  CONSTRAINT finance_payout_request_ref UNIQUE (legal_entity_id, request_ref),
  CONSTRAINT finance_payout_request_id_entity UNIQUE (id, legal_entity_id),
  CONSTRAINT finance_payout_request_schedule_fk FOREIGN KEY (schedule_config_id, legal_entity_id)
    REFERENCES finance_payout_schedule_configs(id, legal_entity_id)
);
CREATE UNIQUE INDEX finance_payout_request_scheduled_once
  ON finance_payout_requests (schedule_config_id, scheduled_for)
  WHERE trigger_type = 'SCHEDULED_FALLBACK';
CREATE INDEX finance_payout_requests_hotel
  ON finance_payout_requests (legal_entity_id, hotel_ref, requested_at DESC);

CREATE TABLE finance_payout_reconciliation_cases (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id     uuid NOT NULL REFERENCES finance_legal_entities(id),
  payout_request_id   uuid NOT NULL,
  case_ref            text NOT NULL CHECK (length(case_ref) BETWEEN 1 AND 200),
  status              text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_REVIEW','RESOLVED','CANCELLED')),
  reason_code         text NOT NULL CHECK (length(reason_code) BETWEEN 1 AND 120),
  owner_ref           text,
  resolution_code     text,
  workflow_metadata   jsonb NOT NULL DEFAULT '{}',
  opened_at           timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  resolved_at         timestamptz,
  CONSTRAINT finance_payout_reconciliation_state CHECK (
    (status = 'RESOLVED' AND resolved_at IS NOT NULL AND resolution_code IS NOT NULL) OR
    (status <> 'RESOLVED' AND resolved_at IS NULL)
  ),
  CONSTRAINT finance_payout_reconciliation_ref UNIQUE (legal_entity_id, case_ref),
  CONSTRAINT finance_payout_reconciliation_request UNIQUE (payout_request_id),
  CONSTRAINT finance_payout_reconciliation_fk FOREIGN KEY (payout_request_id, legal_entity_id)
    REFERENCES finance_payout_requests(id, legal_entity_id)
);

CREATE TRIGGER finance_payout_timing_rules_immutable
BEFORE UPDATE OR DELETE ON finance_payout_timing_rules
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();
CREATE TRIGGER finance_payout_requests_immutable
BEFORE UPDATE OR DELETE ON finance_payout_requests
FOR EACH ROW EXECUTE FUNCTION finance_reject_update_delete();

ALTER TABLE finance_payout_timing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_timing_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_schedule_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_schedule_configs FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_reconciliation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_payout_reconciliation_cases FORCE ROW LEVEL SECURITY;

CREATE POLICY finance_payout_timing_rules_scope ON finance_payout_timing_rules
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_payout_schedule_configs_scope ON finance_payout_schedule_configs
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_payout_requests_scope ON finance_payout_requests
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_payout_reconciliation_cases_scope ON finance_payout_reconciliation_cases
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());

REVOKE ALL ON finance_payout_timing_rules, finance_payout_schedule_configs,
  finance_payout_requests, finance_payout_reconciliation_cases FROM PUBLIC;
