-- Isolated AIRREST notification feasibility schema. Run only after run.mjs verifies the POC container.
DROP SCHEMA IF EXISTS poc001 CASCADE;
CREATE SCHEMA poc001;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'poc001_client') THEN
    CREATE ROLE poc001_client NOLOGIN;
  END IF;
END $$;

CREATE TABLE poc001.principals (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('GUEST','REGISTERED','PARTNER','ADMIN')),
  tenant_id uuid NOT NULL
);
CREATE TABLE poc001.bookings (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES poc001.principals(id),
  tenant_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'PENDING',
  version integer NOT NULL DEFAULT 0
);
CREATE TABLE poc001.business_state (
  id uuid PRIMARY KEY,
  state text NOT NULL,
  revision integer NOT NULL,
  recipient_id uuid NOT NULL REFERENCES poc001.principals(id),
  tenant_id uuid NOT NULL
);
CREATE TABLE poc001.notification_outbox (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_id uuid NOT NULL,
  aggregate_version integer NOT NULL,
  event_type text NOT NULL,
  recipient_id uuid NOT NULL REFERENCES poc001.principals(id),
  tenant_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','RETRY','DONE','DEAD')),
  attempt_count integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_until timestamptz,
  processing_owner text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  processed_at timestamptz,
  last_error text,
  UNIQUE (aggregate_id, aggregate_version, event_type)
);
CREATE INDEX notification_outbox_due ON poc001.notification_outbox(status,available_at,lease_until);
CREATE TABLE poc001.notification_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  recipient_id uuid NOT NULL REFERENCES poc001.principals(id),
  tenant_id uuid NOT NULL,
  template text NOT NULL DEFAULT 'POC_TEMPLATE',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (event_id, recipient_id)
);
CREATE INDEX notification_inbox_owner ON poc001.notification_inbox(recipient_id,created_at DESC);
CREATE TABLE poc001.partner_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  label text NOT NULL
);

-- This is a *policy logic harness*. JWT claims are injected by the trusted test driver.
-- Bare PostgreSQL GUC settings can be spoofed by a SQL-capable caller and never prove Supabase Auth security.
ALTER TABLE poc001.principals ENABLE ROW LEVEL SECURITY;
ALTER TABLE poc001.principals FORCE ROW LEVEL SECURITY;
ALTER TABLE poc001.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE poc001.bookings FORCE ROW LEVEL SECURITY;
ALTER TABLE poc001.notification_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE poc001.notification_inbox FORCE ROW LEVEL SECURITY;
ALTER TABLE poc001.partner_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE poc001.partner_alerts FORCE ROW LEVEL SECURITY;
CREATE POLICY principal_self_select ON poc001.principals FOR SELECT TO poc001_client
  USING (id = NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid);
CREATE POLICY booking_owner ON poc001.bookings FOR SELECT TO poc001_client
  USING (owner_id = NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid);
CREATE POLICY inbox_owner_select ON poc001.notification_inbox FOR SELECT TO poc001_client
  USING (recipient_id = NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid);
CREATE POLICY inbox_owner_update ON poc001.notification_inbox FOR UPDATE TO poc001_client
  USING (recipient_id = NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid)
  WITH CHECK (recipient_id = NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid);
CREATE POLICY partner_tenant_read ON poc001.partner_alerts FOR SELECT TO poc001_client
  USING (
    current_setting('request.jwt.claim.is_anonymous',true) = 'false'
    AND tenant_id = NULLIF(current_setting('request.jwt.claim.tenant_id',true),'')::uuid
    AND EXISTS (
      SELECT 1 FROM poc001.principals p
      WHERE p.id = NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
      AND p.tenant_id = partner_alerts.tenant_id AND p.kind = 'PARTNER'
    )
  );
GRANT USAGE ON SCHEMA poc001 TO poc001_client;
GRANT SELECT ON poc001.bookings, poc001.notification_inbox, poc001.partner_alerts TO poc001_client;
GRANT UPDATE(read_at) ON poc001.notification_inbox TO poc001_client;
GRANT SELECT ON poc001.principals TO poc001_client;
