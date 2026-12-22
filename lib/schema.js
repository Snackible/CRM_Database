// One schema for both Postgres hosts (Neon in production, PGlite locally). Everything is IF NOT EXISTS,
// so it runs safely on every cold start.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS imports (
  id serial PRIMARY KEY,
  filename text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  total_rows int NOT NULL DEFAULT 0,
  rows_done int NOT NULL DEFAULT 0,
  added int NOT NULL DEFAULT 0,
  duplicates int NOT NULL DEFAULT 0,
  unmatched int NOT NULL DEFAULT 0,
  skipped int NOT NULL DEFAULT 0,
  mapping jsonb NOT NULL DEFAULT '{}',
  options jsonb NOT NULL DEFAULT '{}',
  errors jsonb NOT NULL DEFAULT '[]',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS clients (
  id serial PRIMARY KEY,
  client_code text,
  name text NOT NULL,
  segment text,
  city text,
  owner text,
  email text,
  phone text,
  since date,
  is_sample boolean NOT NULL DEFAULT false,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS clients_code_key ON clients (lower(client_code)) WHERE client_code IS NOT NULL AND client_code <> '';

CREATE TABLE IF NOT EXISTS contacts (
  id serial PRIMARY KEY,
  client_id int NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name text, role text, phone text, email text
);
CREATE INDEX IF NOT EXISTS contacts_client_idx ON contacts (client_id);

CREATE TABLE IF NOT EXISTS notes (
  id serial PRIMARY KEY,
  client_id int NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  body text NOT NULL,
  author text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notes_client_idx ON notes (client_id);

CREATE TABLE IF NOT EXISTS documents (
  id serial PRIMARY KEY,
  client_id int NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  text text NOT NULL,
  chars int NOT NULL DEFAULT 0,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_client_idx ON documents (client_id);

CREATE TABLE IF NOT EXISTS facts (
  id serial PRIMARY KEY,
  client_id int NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  category text NOT NULL,
  key text NOT NULL,
  value text NOT NULL,
  source_type text NOT NULL DEFAULT 'manual',
  source_label text,
  source_date date,
  snippet text,
  document_id int REFERENCES documents(id) ON DELETE SET NULL,
  confirmed_on date,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS facts_client_idx ON facts (client_id);

CREATE TABLE IF NOT EXISTS purchases (
  id bigserial PRIMARY KEY,
  client_id int REFERENCES clients(id) ON DELETE CASCADE,
  raw_client jsonb,
  raw_key text,
  order_ref text,
  order_date date,
  product text,
  quantity numeric,
  rate numeric,
  amount numeric,
  channel text,
  source text NOT NULL DEFAULT 'manual',
  extra jsonb NOT NULL DEFAULT '{}',
  row_hash text UNIQUE,
  import_id int REFERENCES imports(id) ON DELETE SET NULL,
  entered_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchases_client_idx ON purchases (client_id);
CREATE INDEX IF NOT EXISTS purchases_date_idx ON purchases (order_date);
CREATE INDEX IF NOT EXISTS purchases_import_idx ON purchases (import_id);
CREATE INDEX IF NOT EXISTS purchases_unmatched_idx ON purchases (raw_key) WHERE client_id IS NULL;

CREATE TABLE IF NOT EXISTS client_aliases (
  alias_key text PRIMARY KEY,
  client_id int NOT NULL REFERENCES clients(id) ON DELETE CASCADE
);

-- Where an import came from: an uploaded CSV, or a Google Sheet feed (see lib/sheets.js, lib/sheetSync.js).
ALTER TABLE imports ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'csv';

CREATE TABLE IF NOT EXISTS sheet_sources (
  id serial PRIMARY KEY,
  name text NOT NULL,
  sheet_id text NOT NULL,
  tab text NOT NULL,
  mapping jsonb NOT NULL,
  options jsonb NOT NULL DEFAULT '{}',
  last_synced_at timestamptz,
  last_result jsonb,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Leads and prospects (from a Google Sheet leads feed) are clients with stage 'lead' until they order.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'client';
ALTER TABLE clients ADD COLUMN IF NOT EXISTS import_id int REFERENCES imports(id) ON DELETE SET NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS lead_key text;
CREATE INDEX IF NOT EXISTS clients_lead_key_idx ON clients (lead_key) WHERE lead_key IS NOT NULL;
ALTER TABLE sheet_sources ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'purchases';

-- Which sheet rows a leads feed has already loaded, so reading the sheet again adds only what changed.
CREATE TABLE IF NOT EXISTS lead_rows (
  source_id int NOT NULL REFERENCES sheet_sources(id) ON DELETE CASCADE,
  row_hash text NOT NULL,
  client_id int REFERENCES clients(id) ON DELETE CASCADE,
  import_id int REFERENCES imports(id) ON DELETE SET NULL,
  PRIMARY KEY (source_id, row_hash)
);

CREATE TABLE IF NOT EXISTS import_mappings (
  source text PRIMARY KEY,
  mapping jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- What Gemini made of a question the rules could not read, kept so asking it again never costs another call.
CREATE TABLE IF NOT EXISTS ai_cache (
  key text PRIMARY KEY,
  plan jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Orders that are not sales (duplicates, cancellations, returns to origin, internal POs, see lib/status.js) stay on
-- file but are left out of every total. "sales" is the purchases that count; all revenue and order figures read it.
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS counted boolean NOT NULL DEFAULT true;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS repeated_po boolean NOT NULL DEFAULT false; -- the same PO entered twice, see lib/sales.js

-- A client an admin has hidden (e.g. a marketplace entity that is not really a B2B account) stays on file with
-- its full order history, but is left out of every list, search and total. The "sales" view folds this in, so
-- almost everywhere that reads sales needs no separate check; lib/stats.js's own client listing filters it too.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
CREATE OR REPLACE VIEW sales AS
  SELECT p.* FROM purchases p JOIN clients c ON c.id = p.client_id WHERE p.counted AND NOT p.repeated_po AND NOT c.hidden;

-- A lead's place in the BD pipeline (New, Contacted, ...), editable from the Leads page. Null until set.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS lead_stage text;

-- Where a lead-sourced client (and its lead-sourced contacts) came from in its sheet: which feed, and which row.
-- Set once, when the row first creates the client or the contact. Editing the name, owner, phone or email in the
-- CRM then tries to write the same cell back to the sheet (lib/leadSync.js) -- best effort: the row shifts if
-- someone inserts or deletes rows above it in the sheet between then and now.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS lead_source_id int REFERENCES sheet_sources(id) ON DELETE SET NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS lead_row int;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS lead_source_id int REFERENCES sheet_sources(id) ON DELETE SET NULL;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS lead_row int;
ALTER TABLE lead_rows ADD COLUMN IF NOT EXISTS row_number int;

-- Small shared timestamps, e.g. when the Google Sheet feeds were last read, so only one visitor starts a sync.
CREATE TABLE IF NOT EXISTS app_state (
  key text PRIMARY KEY,
  at timestamptz NOT NULL
);

-- Each run of the 10-day reminder screen (Vercel Cron). A durable snapshot of who was due for a re-pitch or a
-- follow-up at that moment: counts plus a capped sample, so a later screening-mail step can render a digest
-- without recomputing, and the Reminders page can show when the screen last ran. See lib/reminders.js.
CREATE TABLE IF NOT EXISTS reminder_screens (
  id serial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  lead_days int NOT NULL,
  regulars int NOT NULL DEFAULT 0,
  leads int NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'
);
-- What happened when the screen tried to email its digest: { sent } / { skipped, reason } / { error }. See lib/mailer.js.
ALTER TABLE reminder_screens ADD COLUMN IF NOT EXISTS mail_result jsonb;
`;
