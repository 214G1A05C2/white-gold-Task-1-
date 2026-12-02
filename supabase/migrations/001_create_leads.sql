-- White & Gold AI Solutions — Task 1 (Leads API)
-- Schema for managing Greater Toronto Area real estate leads and agent notes.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Controlled enum types for lead workflow and acquisition channels
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lead_status') THEN
    CREATE TYPE lead_status AS ENUM (
      'new',
      'contacted',
      'qualified',
      'closed_won',
      'closed_lost'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lead_source') THEN
    CREATE TYPE lead_source AS ENUM (
      'website',
      'instagram',
      'facebook',
      'phone',
      'referral'
    );
  END IF;
END $$;

-- Primary leads table
CREATE TABLE IF NOT EXISTS public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) > 0 AND char_length(name) <= 200),
  phone_raw text NOT NULL CHECK (char_length(btrim(phone_raw)) > 0),
  phone_normalized text NOT NULL UNIQUE CHECK (phone_normalized ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  email text CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source lead_source NOT NULL,
  budget numeric(14, 2) CHECK (budget IS NULL OR budget > 0),
  looking_for text CHECK (looking_for IS NULL OR char_length(looking_for) <= 1000),
  status lead_status NOT NULL DEFAULT 'new',
  submission_count integer NOT NULL DEFAULT 1 CHECK (submission_count >= 1),
  last_submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Append-only timestamped notes added over time by agents or duplicate submissions
CREATE TABLE IF NOT EXISTS public.lead_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(btrim(content)) > 0 AND char_length(content) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes supporting filtered keyset pagination across thousands of leads
CREATE INDEX IF NOT EXISTS idx_leads_created_id
  ON public.leads (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_leads_status_created_id
  ON public.leads (status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_leads_source_created_id
  ON public.leads (source, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_leads_status_source_created_id
  ON public.leads (status, source, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_leads_email
  ON public.leads (email)
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lead_notes_lead_created
  ON public.lead_notes (lead_id, created_at ASC);

-- Automatically maintain updated_at on any row update
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_set_updated_at ON public.leads;
CREATE TRIGGER trg_leads_set_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Lock down direct public/anon access via RLS; the Next.js API accesses tables server-side with the service role key.
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notes ENABLE ROW LEVEL SECURITY;
