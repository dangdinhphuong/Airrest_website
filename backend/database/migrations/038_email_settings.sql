CREATE TABLE IF NOT EXISTS email_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  settings_enc text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
