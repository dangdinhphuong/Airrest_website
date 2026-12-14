-- Sprint 01 Finance Foundation additions beyond FIS-01.
-- Policy-neutral governance primitives only. This migration does not decide
-- principal/agent, custody, invoice/tax, recognition, service scope or payout policy.

CREATE TABLE finance_legal_entity_profiles (
  legal_entity_id   uuid PRIMARY KEY REFERENCES finance_legal_entities(id) ON DELETE RESTRICT,
  legal_name        text NOT NULL CHECK (length(legal_name) BETWEEN 1 AND 240),
  jurisdiction_code text CHECK (jurisdiction_code IS NULL OR length(jurisdiction_code) BETWEEN 2 AND 32),
  registration_ref  text,
  metadata          jsonb NOT NULL DEFAULT '{}',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE finance_operating_units (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  unit_ref        text NOT NULL CHECK (length(unit_ref) BETWEEN 1 AND 120),
  display_name    text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 200),
  unit_kind       text NOT NULL DEFAULT 'GENERIC' CHECK (length(unit_kind) BETWEEN 1 AND 80),
  status          text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  effective_from  timestamptz NOT NULL,
  effective_to    timestamptz,
  metadata        jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_operating_unit_dates CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT finance_operating_unit_ref UNIQUE (legal_entity_id, unit_ref),
  CONSTRAINT finance_operating_unit_id_entity UNIQUE (id, legal_entity_id)
);

CREATE TABLE finance_contracts (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_ref            text NOT NULL UNIQUE CHECK (length(contract_ref) BETWEEN 1 AND 160),
  party_a_legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  party_b_legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  status                  text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','ACTIVE','SUSPENDED','TERMINATING','TERMINATED')),
  metadata                jsonb NOT NULL DEFAULT '{}',
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_contract_distinct_parties CHECK (party_a_legal_entity_id <> party_b_legal_entity_id)
);
CREATE INDEX finance_contracts_party_a ON finance_contracts (party_a_legal_entity_id, contract_ref);
CREATE INDEX finance_contracts_party_b ON finance_contracts (party_b_legal_entity_id, contract_ref);

CREATE TABLE finance_contract_versions (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id           uuid NOT NULL REFERENCES finance_contracts(id) ON DELETE RESTRICT,
  version_no            integer NOT NULL CHECK (version_no > 0),
  status                text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','RETIRED')),
  effective_from        timestamptz NOT NULL,
  effective_to          timestamptz,
  terms                 jsonb NOT NULL DEFAULT '{}',
  evidence_ref          text,
  created_by_actor_ref  text NOT NULL CHECK (length(created_by_actor_ref) BETWEEN 1 AND 200),
  approved_by_actor_ref text,
  approved_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_contract_version_dates CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT finance_contract_version_approval CHECK (
    (status = 'APPROVED' AND approved_by_actor_ref IS NOT NULL AND approved_at IS NOT NULL) OR
    (status <> 'APPROVED')
  ),
  CONSTRAINT finance_contract_version_distinct_actors CHECK (
    approved_by_actor_ref IS NULL OR approved_by_actor_ref <> created_by_actor_ref
  ),
  CONSTRAINT finance_contract_version_number UNIQUE (contract_id, version_no)
);
CREATE INDEX finance_contract_versions_effective
  ON finance_contract_versions (contract_id, effective_from, effective_to)
  WHERE status = 'APPROVED';

-- Serialize approval of versions per contract and reject overlapping approved
-- effective windows. The terms remain opaque so unresolved business policy is not encoded.
CREATE OR REPLACE FUNCTION finance_guard_contract_version_overlap()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status <> 'APPROVED' THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.contract_id::text, 0));
  IF EXISTS (
    SELECT 1
    FROM finance_contract_versions v
    WHERE v.contract_id = NEW.contract_id
      AND v.status = 'APPROVED'
      AND v.id <> NEW.id
      AND tstzrange(v.effective_from, v.effective_to, '[)') &&
          tstzrange(NEW.effective_from, NEW.effective_to, '[)')
  ) THEN
    RAISE EXCEPTION 'approved contract version effective window overlaps existing version'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_contract_version_overlap_guard
BEFORE INSERT OR UPDATE OF status, effective_from, effective_to ON finance_contract_versions
FOR EACH ROW EXECUTE FUNCTION finance_guard_contract_version_overlap();

CREATE OR REPLACE FUNCTION finance_guard_approved_contract_version_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'APPROVED' THEN
    RAISE EXCEPTION 'APPROVED contract version is immutable' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER finance_contract_version_immutable_guard
BEFORE UPDATE OR DELETE ON finance_contract_versions
FOR EACH ROW EXECUTE FUNCTION finance_guard_approved_contract_version_immutable();

CREATE TABLE finance_role_grants (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  principal_ref   text NOT NULL CHECK (length(principal_ref) BETWEEN 1 AND 200),
  role_code       text NOT NULL CHECK (role_code IN (
    'FINANCE_MAKER','FINANCE_CHECKER','TREASURY','ACCOUNTANT','AUDITOR','PARTNER_FINANCE'
  )),
  permissions     text[] NOT NULL DEFAULT '{}',
  effective_from  timestamptz NOT NULL,
  effective_to    timestamptz,
  status          text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
  granted_by_ref  text NOT NULL CHECK (length(granted_by_ref) BETWEEN 1 AND 200),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_role_grant_dates CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT finance_role_grant_unique UNIQUE (legal_entity_id, principal_ref, role_code, effective_from)
);
CREATE INDEX finance_role_grants_principal
  ON finance_role_grants (legal_entity_id, principal_ref, status, effective_from, effective_to);

CREATE TABLE finance_dual_control_actions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id uuid NOT NULL REFERENCES finance_legal_entities(id),
  action_ref      text NOT NULL CHECK (length(action_ref) BETWEEN 1 AND 200),
  action_type     text NOT NULL CHECK (length(action_type) BETWEEN 1 AND 120),
  subject_ref     text NOT NULL CHECK (length(subject_ref) BETWEEN 1 AND 240),
  maker_ref       text NOT NULL CHECK (length(maker_ref) BETWEEN 1 AND 200),
  checker_ref     text,
  status          text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  payload         jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  decided_at      timestamptz,
  CONSTRAINT finance_dual_control_distinct_actors CHECK (checker_ref IS NULL OR checker_ref <> maker_ref),
  CONSTRAINT finance_dual_control_state CHECK (
    (status = 'PENDING' AND checker_ref IS NULL AND decided_at IS NULL) OR
    (status IN ('APPROVED','REJECTED') AND checker_ref IS NOT NULL AND decided_at IS NOT NULL) OR
    (status = 'CANCELLED' AND decided_at IS NOT NULL)
  ),
  CONSTRAINT finance_dual_control_action_ref UNIQUE (legal_entity_id, action_ref)
);

ALTER TABLE finance_legal_entity_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_legal_entity_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_operating_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_operating_units FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_contracts FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_contract_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_contract_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_role_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_role_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_dual_control_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_dual_control_actions FORCE ROW LEVEL SECURITY;

CREATE POLICY finance_legal_entity_profiles_scope ON finance_legal_entity_profiles
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_operating_units_scope ON finance_operating_units
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_contracts_scope ON finance_contracts
  USING (finance_current_legal_entity_id() IN (party_a_legal_entity_id, party_b_legal_entity_id))
  WITH CHECK (finance_current_legal_entity_id() IN (party_a_legal_entity_id, party_b_legal_entity_id));
CREATE POLICY finance_contract_versions_scope ON finance_contract_versions
  USING (EXISTS (
    SELECT 1 FROM finance_contracts c
    WHERE c.id = contract_id
      AND finance_current_legal_entity_id() IN (c.party_a_legal_entity_id, c.party_b_legal_entity_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM finance_contracts c
    WHERE c.id = contract_id
      AND finance_current_legal_entity_id() IN (c.party_a_legal_entity_id, c.party_b_legal_entity_id)
  ));
CREATE POLICY finance_role_grants_scope ON finance_role_grants
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
CREATE POLICY finance_dual_control_scope ON finance_dual_control_actions
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());

REVOKE ALL ON finance_legal_entity_profiles, finance_operating_units, finance_contracts,
  finance_contract_versions, finance_role_grants, finance_dual_control_actions FROM PUBLIC;

