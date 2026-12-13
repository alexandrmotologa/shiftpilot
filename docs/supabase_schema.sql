-- Standalone migration script for ShiftPilot isolated tables on Supabase (testeazycode-apps).
-- Run once in the Supabase SQL Editor, then configure Vercel env vars:
--   SUPABASE_URL, SUPABASE_API_KEY, SHIFTPILOT_SERVER_DB_SECRET

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS shiftpilot_internal;
REVOKE ALL ON SCHEMA shiftpilot_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA shiftpilot_internal TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS shiftpilot_internal.app_config (
  key text PRIMARY KEY,
  secret_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE shiftpilot_internal.app_config FROM PUBLIC, anon, authenticated;
ALTER TABLE shiftpilot_internal.app_config ENABLE ROW LEVEL SECURITY;

-- Replace <SHA256_OF_YOUR_SHIFTPILOT_SERVER_DB_SECRET> with the lowercase hex SHA-256 of SHIFTPILOT_SERVER_DB_SECRET:
-- INSERT INTO shiftpilot_internal.app_config (key, secret_hash)
-- VALUES ('server_secret', '<SHA256_OF_YOUR_SHIFTPILOT_SERVER_DB_SECRET>')
-- ON CONFLICT (key) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, updated_at = now();

CREATE OR REPLACE FUNCTION shiftpilot_internal.verify_server_secret()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  provided text;
  expected_hash text;
BEGIN
  provided := coalesce(current_setting('request.headers', true)::jsonb ->> 'x-shiftpilot-server-secret', '');
  IF provided = '' THEN
    RETURN false;
  END IF;
  SELECT secret_hash INTO expected_hash
  FROM shiftpilot_internal.app_config
  WHERE key = 'server_secret'
  LIMIT 1;
  IF expected_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN encode(extensions.digest(convert_to(provided, 'UTF8'), 'sha256'), 'hex') = expected_hash;
END;
$$;

REVOKE ALL ON FUNCTION shiftpilot_internal.verify_server_secret() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shiftpilot_internal.verify_server_secret() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.shiftpilot_workspaces (
  id text PRIMARY KEY,
  version int NOT NULL DEFAULT 1,
  week_start_iso text NOT NULL,
  policy jsonb NOT NULL,
  metrics jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shiftpilot_operators (
  workspace_id text NOT NULL REFERENCES public.shiftpilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  team text NOT NULL,
  role_title text NOT NULL,
  hourly_rate_eur numeric(10, 2) NOT NULL,
  certifications jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'active',
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.shiftpilot_shifts (
  workspace_id text NOT NULL REFERENCES public.shiftpilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  team text NOT NULL,
  shift_label text NOT NULL,
  shift_type text NOT NULL,
  start_iso text NOT NULL,
  end_iso text NOT NULL,
  duration_hours numeric(5, 2) NOT NULL,
  required_certifications jsonb NOT NULL DEFAULT '[]'::jsonb,
  assigned_operator_id text,
  previous_operator_id text,
  status text NOT NULL,
  callout_reason text,
  callout_intent text,
  overtime_cost_delta_eur numeric(10, 2) NOT NULL DEFAULT 0,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.shiftpilot_audit_log (
  workspace_id text NOT NULL REFERENCES public.shiftpilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  created_at text NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  summary text NOT NULL,
  metadata jsonb,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.shiftpilot_outbox (
  workspace_id text NOT NULL REFERENCES public.shiftpilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  created_at text NOT NULL,
  channel text NOT NULL,
  recipient text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.shiftpilot_rate_limits (
  bucket_key text PRIMARY KEY,
  window_start bigint NOT NULL,
  request_count int NOT NULL
);

ALTER TABLE public.shiftpilot_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shiftpilot_operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shiftpilot_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shiftpilot_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shiftpilot_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shiftpilot_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shiftpilot_workspaces_secret_gate ON public.shiftpilot_workspaces;
CREATE POLICY shiftpilot_workspaces_secret_gate ON public.shiftpilot_workspaces
  FOR ALL USING (shiftpilot_internal.verify_server_secret())
  WITH CHECK (shiftpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS shiftpilot_operators_secret_gate ON public.shiftpilot_operators;
CREATE POLICY shiftpilot_operators_secret_gate ON public.shiftpilot_operators
  FOR ALL USING (shiftpilot_internal.verify_server_secret())
  WITH CHECK (shiftpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS shiftpilot_shifts_secret_gate ON public.shiftpilot_shifts;
CREATE POLICY shiftpilot_shifts_secret_gate ON public.shiftpilot_shifts
  FOR ALL USING (shiftpilot_internal.verify_server_secret())
  WITH CHECK (shiftpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS shiftpilot_audit_secret_gate ON public.shiftpilot_audit_log;
CREATE POLICY shiftpilot_audit_secret_gate ON public.shiftpilot_audit_log
  FOR ALL USING (shiftpilot_internal.verify_server_secret())
  WITH CHECK (shiftpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS shiftpilot_outbox_secret_gate ON public.shiftpilot_outbox;
CREATE POLICY shiftpilot_outbox_secret_gate ON public.shiftpilot_outbox
  FOR ALL USING (shiftpilot_internal.verify_server_secret())
  WITH CHECK (shiftpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS shiftpilot_rate_limits_secret_gate ON public.shiftpilot_rate_limits;
CREATE POLICY shiftpilot_rate_limits_secret_gate ON public.shiftpilot_rate_limits
  FOR ALL USING (shiftpilot_internal.verify_server_secret())
  WITH CHECK (shiftpilot_internal.verify_server_secret());
