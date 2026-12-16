-- TM Stats: Coach course and the opt-in public coach listing (December 2026)
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
-- One new table; nothing existing changes.
--
-- One row per coach who has passed the course check:
--   passed_at       when they passed (a retake keeps the first date)
--   certificate_id  the short id printed on their certificate, e.g. TMC-7KQ4MX2P
--   listed          whether they appear on the public /coaches page. OFF unless the coach switches it on.
--   listing         what the coach chose to show: displayName, club, town, country, contact
--
-- The app works before this is run: the course can be read, /coaches shows its
-- empty state, and a coach who passes is told the result could not be saved yet.

CREATE TABLE IF NOT EXISTS public.coach_course (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  passed_at TIMESTAMPTZ,
  certificate_id TEXT UNIQUE,
  listed BOOLEAN NOT NULL DEFAULT false,
  listing JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.coach_course ENABLE ROW LEVEL SECURITY;

-- A coach can read their own row and nobody else's.
-- There is no insert, update or delete policy on purpose: the pass is marked on
-- the server, and the listing is checked on the server (field lengths, safe
-- contact links) before it is saved, both through the service role. If coaches
-- could write the row directly they could record a pass without taking the check.
-- The public /coaches page also reads through the server, which returns only
-- rows with listed = true and only the fields in "listing".
DROP POLICY IF EXISTS "Coaches read own course row" ON public.coach_course;
CREATE POLICY "Coaches read own course row" ON public.coach_course FOR SELECT USING (auth.uid() = user_id);

REVOKE ALL ON public.coach_course FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.coach_course FROM authenticated;

CREATE INDEX IF NOT EXISTS coach_course_listed_idx ON public.coach_course (passed_at) WHERE listed = true;
