-- AIRREST Finance MVP hotel-requested payout workflow.
-- Adds operational workflow/history around immutable 045 payout requests.
-- No bank execution, GL, tax, invoice, netting or legal/accounting policy is introduced.

CREATE TABLE finance_hotel_payout_request_workflows (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_entity_id      uuid NOT NULL REFERENCES finance_legal_entities(id),
  payout_request_id    uuid NOT NULL,
  hotel_payout_id      uuid NOT NULL REFERENCES hotel_payouts(id) ON DELETE RESTRICT,
  hotel_id             uuid NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
  amount_minor         bigint NOT NULL CHECK (amount_minor > 0),
  currency             text NOT NULL DEFAULT 'VND' CHECK (currency ~ '^[A-Z]{3}$'),
  status               text NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED','APPROVED','REJECTED','PAID')),
  requested_by         uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  decided_by           uuid REFERENCES accounts(id) ON DELETE SET NULL,
  decided_at           timestamptz,
  decision_note        text CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  operational_debt_id  uuid,
  payment_ref          text CHECK (payment_ref IS NULL OR length(payment_ref) <= 200),
  paid_by              uuid REFERENCES accounts(id) ON DELETE SET NULL,
  paid_at              timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_hotel_payout_workflow_request UNIQUE (payout_request_id),
  CONSTRAINT finance_hotel_payout_workflow_request_fk FOREIGN KEY (payout_request_id, legal_entity_id)
    REFERENCES finance_payout_requests(id, legal_entity_id),
  CONSTRAINT finance_hotel_payout_workflow_debt_fk FOREIGN KEY (operational_debt_id, legal_entity_id)
    REFERENCES finance_operational_debts(id, legal_entity_id),
  CONSTRAINT finance_hotel_payout_workflow_state CHECK (
    (status = 'REQUESTED' AND decided_by IS NULL AND decided_at IS NULL AND operational_debt_id IS NULL AND paid_at IS NULL) OR
    (status = 'REJECTED' AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND operational_debt_id IS NULL AND paid_at IS NULL) OR
    (status = 'APPROVED' AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND operational_debt_id IS NOT NULL AND paid_at IS NULL) OR
    (status = 'PAID' AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND operational_debt_id IS NOT NULL AND paid_by IS NOT NULL AND paid_at IS NOT NULL AND payment_ref IS NOT NULL)
  )
);

CREATE UNIQUE INDEX finance_hotel_payout_one_active_request
  ON finance_hotel_payout_request_workflows (hotel_payout_id)
  WHERE status IN ('REQUESTED','APPROVED');
CREATE INDEX finance_hotel_payout_workflow_hotel
  ON finance_hotel_payout_request_workflows (hotel_id, created_at DESC);
CREATE INDEX finance_hotel_payout_workflow_status
  ON finance_hotel_payout_request_workflows (status, created_at DESC);

CREATE TABLE finance_hotel_payout_request_history (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id           uuid NOT NULL REFERENCES finance_hotel_payout_request_workflows(id) ON DELETE RESTRICT,
  action                text NOT NULL CHECK (action IN ('REQUESTED','APPROVED','REJECTED','PAID')),
  actor_id              uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  note                  text CHECK (note IS NULL OR length(note) <= 500),
  payment_ref           text CHECK (payment_ref IS NULL OR length(payment_ref) <= 200),
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX finance_hotel_payout_request_history_workflow
  ON finance_hotel_payout_request_history (workflow_id, created_at, id);

ALTER TABLE finance_hotel_payout_request_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_hotel_payout_request_workflows FORCE ROW LEVEL SECURITY;
CREATE POLICY finance_hotel_payout_request_workflows_scope ON finance_hotel_payout_request_workflows
  USING (legal_entity_id = finance_current_legal_entity_id())
  WITH CHECK (legal_entity_id = finance_current_legal_entity_id());
REVOKE ALL ON finance_hotel_payout_request_workflows FROM PUBLIC;

