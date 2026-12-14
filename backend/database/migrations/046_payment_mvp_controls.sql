-- AIRREST Finance MVP use case 2.
-- Minimal controls for customer funds, direct hotel collection and refund uncertainty.

ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_status_check;
ALTER TABLE refunds
  ADD CONSTRAINT refunds_status_check
  CHECK (status IN ('PENDING','PROCESSING','REFUNDED','MANUAL_REQUIRED','UNKNOWN'));

CREATE TABLE IF NOT EXISTS payment_funds_controls (
  payment_id       uuid PRIMARY KEY REFERENCES payments(id) ON DELETE RESTRICT,
  booking_id       uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  hotel_id         uuid NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
  source_kind      text NOT NULL CHECK (source_kind IN ('AIRREST_COLLECTED','HOTEL_DIRECT')),
  holder           text NOT NULL CHECK (holder IN ('AIRREST','HOTEL')),
  state            text NOT NULL CHECK (state IN ('HELD','EXTERNAL_COLLECTED','PARTIALLY_REFUNDED','REFUNDED','RELEASED')),
  received_vnd     bigint NOT NULL CHECK (received_vnd > 0),
  refunded_vnd     bigint NOT NULL DEFAULT 0 CHECK (refunded_vnd >= 0 AND refunded_vnd <= received_vnd),
  metadata         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_funds_controls_holder_source CHECK (
    (source_kind = 'AIRREST_COLLECTED' AND holder = 'AIRREST' AND state <> 'EXTERNAL_COLLECTED') OR
    (source_kind = 'HOTEL_DIRECT' AND holder = 'HOTEL' AND state = 'EXTERNAL_COLLECTED')
  )
);

CREATE INDEX IF NOT EXISTS payment_funds_controls_booking
  ON payment_funds_controls (booking_id, created_at DESC);
