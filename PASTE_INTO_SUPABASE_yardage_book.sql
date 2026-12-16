-- TM Stats: yardage book ("My bag"). One new table; nothing existing changes.
-- One row per golfer. clubs is a list like:
--   [{"name":"7 iron","carry":165,"total":172,"note":"low punch 150","wedge":false,"half":null,"threeQuarter":null}]
-- Safe to run more than once. Written 16 Dec 2026.
CREATE TABLE IF NOT EXISTS public.yardage_books (
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE PRIMARY KEY,
  clubs JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.yardage_books ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own yardage book" ON public.yardage_books;
CREATE POLICY "Users manage own yardage book" ON public.yardage_books FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
