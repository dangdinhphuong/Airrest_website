-- P3 MVP use case 1: airport subsidy policy + passenger verification infrastructure.
-- This migration intentionally leaves OQ-06/OQ-16/OQ-18 unresolved. It does not
-- assign subsidy amounts by passenger/room/booking and does not define booking,
-- accounting, payout, refund, or production identity-document milestones.

CREATE TABLE finance_airport_subsidy_policy_versions (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id       uuid NOT NULL REFERENCES finance_legal_entities(id),
  airport_code          text NOT NULL CHECK (airport_code ~ '^[A-Z0-9]{3,8}$'),
  policy_code           text NOT NULL CHECK (length(policy_code) BETWEEN 1 AND 120),
  version_no            integer NOT NULL CHECK (version_no > 0),
  status                text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
  effective_from        timestamptz NOT NULL,
  effective_to          timestamptz,
  verification_rules    jsonb NOT NULL DEFAULT '{}',
  provenance            jsonb NOT NULL DEFAULT '{}',
  created_by_actor_ref  text NOT NULL CHECK (length(created_by_actor_ref) BETWEEN 1 AND 200),
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_airport_subsidy_policy_dates CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT finance_airport_subsidy_policy_version UNIQUE (legal_entity_id, airport_code, policy_code, version_no),
  CONSTRAINT finance_airport_subsidy_policy_id_entity UNIQUE (id, legal_entity_id)
);
CREATE INDEX finance_airport_subsidy_policy_effective
  ON finance_airport_subsidy_policy_versions (legal_entity_id, airport_code, policy_code, effective_from, effective_to)
  WHERE status = 'ACTIVE';

CREATE OR REPLACE FUNCTION finance_guard_airport_subsidy_policy_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'ACTIVE' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.legal_entity_id::text || ':' || NEW.airport_code || ':' || NEW.policy_code, 0));
  IF EXISTS (
    SELECT 1 FROM finance_airport_subsidy_policy_versions p
    WHERE p.legal_entity_id = NEW.legal_entity_id
      AND p.airport_code = NEW.airport_code
      AND p.policy_code = NEW.policy_code
      AND p.status = 'ACTIVE'
      AND p.id <> NEW.id
      AND tstzrange(p.effective_from, p.effective_to, '[)') && tstzrange(NEW.effective_from, NEW.effective_to, '[)')
  ) THEN
    RAISE EXCEPTION 'active airport subsidy policy window overlaps existing version' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER finance_airport_subsidy_policy_overlap_guard
BEFORE INSERT OR UPDATE OF status, effective_from, effective_to ON finance_airport_subsidy_policy_versions
FOR EACH ROW EXECUTE FUNCTION finance_guard_airport_subsidy_policy_overlap();

CREATE TABLE finance_passenger_verification_results (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id       uuid NOT NULL REFERENCES finance_legal_entities(id),
  policy_version_id     uuid NOT NULL,
  passenger_ref         text NOT NULL CHECK (length(passenger_ref) BETWEEN 1 AND 200),
  airport_code          text NOT NULL CHECK (airport_code ~ '^[A-Z0-9]{3,8}$'),
  verification_status   text NOT NULL CHECK (verification_status IN ('VERIFIED','REJECTED','REVIEW_REQUIRED')),
  verification_method   text NOT NULL CHECK (length(verification_method) BETWEEN 1 AND 120),
  evidence              jsonb NOT NULL DEFAULT '{}',
  provenance            jsonb NOT NULL DEFAULT '{}',
  request_key           text NOT NULL CHECK (length(request_key) BETWEEN 1 AND 200),
  verified_at           timestamptz NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_passenger_verification_policy_fk FOREIGN KEY (policy_version_id, legal_entity_id)
    REFERENCES finance_airport_subsidy_policy_versions(id, legal_entity_id),
  CONSTRAINT finance_passenger_verification_request UNIQUE (legal_entity_id, request_key),
  CONSTRAINT finance_passenger_verification_id_entity UNIQUE (id, legal_entity_id)
);
CREATE INDEX finance_passenger_verification_lookup
  ON finance_passenger_verification_results (legal_entity_id, passenger_ref, airport_code, verified_at DESC);

CREATE TABLE finance_airport_subsidy_reservations (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id         uuid NOT NULL REFERENCES finance_legal_entities(id),
  policy_version_id       uuid NOT NULL,
  verification_result_id  uuid NOT NULL,
  passenger_ref           text NOT NULL CHECK (length(passenger_ref) BETWEEN 1 AND 200),
  airport_code            text NOT NULL CHECK (airport_code ~ '^[A-Z0-9]{3,8}$'),
  reservation_ref         text NOT NULL CHECK (length(reservation_ref) BETWEEN 1 AND 200),
  state                   text NOT NULL DEFAULT 'CREATED' CHECK (state IN ('CREATED','RESERVED','CONSUMED','RELEASED','EXPIRED')),
  consume_key             text,
  provenance              jsonb NOT NULL DEFAULT '{}',
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_airport_subsidy_reservation_policy_fk FOREIGN KEY (policy_version_id, legal_entity_id)
    REFERENCES finance_airport_subsidy_policy_versions(id, legal_entity_id),
  CONSTRAINT finance_airport_subsidy_reservation_verification_fk FOREIGN KEY (verification_result_id, legal_entity_id)
    REFERENCES finance_passenger_verification_results(id, legal_entity_id),
  CONSTRAINT finance_airport_subsidy_reservation_ref UNIQUE (legal_entity_id, reservation_ref),
  CONSTRAINT finance_airport_subsidy_consume_key UNIQUE (legal_entity_id, consume_key),
  CONSTRAINT finance_airport_subsidy_consume_state CHECK ((state = 'CONSUMED' AND consume_key IS NOT NULL) OR state <> 'CONSUMED')
);

CREATE OR REPLACE FUNCTION finance_guard_airport_subsidy_reservation_transition()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state = OLD.state THEN RETURN NEW; END IF;
  IF NOT (
    (OLD.state = 'CREATED' AND NEW.state IN ('RESERVED','RELEASED','EXPIRED')) OR
    (OLD.state = 'RESERVED' AND NEW.state IN ('CONSUMED','RELEASED','EXPIRED'))
  ) THEN
    RAISE EXCEPTION 'invalid airport subsidy reservation state transition % -> %', OLD.state, NEW.state USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER finance_airport_subsidy_reservation_transition_guard
BEFORE UPDATE OF state ON finance_airport_subsidy_reservations
FOR EACH ROW EXECUTE FUNCTION finance_guard_airport_subsidy_reservation_transition();

ALTER TABLE finance_airport_subsidy_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_airport_subsidy_policy_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_passenger_verification_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_passenger_verification_results FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_airport_subsidy_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_airport_subsidy_reservations FORCE ROW LEVEL SECURITY;

CREATE POLICY finance_airport_subsidy_policy_scope ON finance_airport_subsidy_policy_versions
  USING (legal_entity_id = finance_current_legal_entity_id()) WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_passenger_verification_scope ON finance_passenger_verification_results
  USING (legal_entity_id = finance_current_legal_entity_id()) WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_airport_subsidy_reservation_scope ON finance_airport_subsidy_reservations
  USING (legal_entity_id = finance_current_legal_entity_id()) WITH CHECK (legal_entity_id = finance_current_legal_entity_id());

REVOKE ALL ON finance_airport_subsidy_policy_versions, finance_passenger_verification_results,
  finance_airport_subsidy_reservations FROM PUBLIC;
