-- Supabase Auth Google identities are linked only to existing PASSENGER accounts.
-- No public client may access this mapping directly.
CREATE TABLE IF NOT EXISTS passenger_oauth_identities (
  provider text NOT NULL CHECK (provider = 'google'),
  supabase_user_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, supabase_user_id),
  UNIQUE (account_id, provider)
);
-- Defense in depth for Supabase's exposed public schema. Backend PostgreSQL
-- access remains subject to its existing database role/grants.
ALTER TABLE passenger_oauth_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON passenger_oauth_identities FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON passenger_oauth_identities FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON passenger_oauth_identities FROM authenticated;
  END IF;
END $$;
