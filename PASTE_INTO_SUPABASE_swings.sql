-- TM Stats: Swing videos (December 2026)
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
-- One new table and one private storage bucket; nothing existing changes.
--
-- Who can use it: Elite players, coach accounts, and players on a coach's team.
-- Who can watch a clip: the player who filmed it and the coach of their team. Nobody else.
-- The bucket is private. Videos are only ever handed out as links that stop working after an hour.

CREATE TABLE IF NOT EXISTS public.swing_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  video_path TEXT NOT NULL,
  thumb_path TEXT,
  status TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready')),
  club TEXT,
  area TEXT CHECK (area IN ('offTee', 'approach', 'aroundGreen', 'putting')),
  note TEXT,
  coach_note TEXT,
  coach_note_at TIMESTAMPTZ,
  -- Lines, circles, angles and the shot tracer drawn on the clip, in 0 to 1 coordinates
  drawings JSONB NOT NULL DEFAULT '[]'::jsonb,
  duration_s NUMERIC,
  size_bytes INTEGER,
  mime TEXT,
  -- Safeguarding: the golfer in the clip is under 18, and a parent or guardian has agreed
  under_18 BOOLEAN NOT NULL DEFAULT false,
  guardian_ok BOOLEAN NOT NULL DEFAULT false,
  recorded_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS swing_videos_user_idx ON public.swing_videos (user_id, created_at DESC);

ALTER TABLE public.swing_videos ENABLE ROW LEVEL SECURITY;

-- A player can read their own clips. Every write goes through the server
-- (service role), which checks the plan, the 20 clip cap and coach access.
DROP POLICY IF EXISTS "Players read own swings" ON public.swing_videos;
CREATE POLICY "Players read own swings" ON public.swing_videos FOR SELECT USING (auth.uid() = user_id);
REVOKE ALL ON public.swing_videos FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.swing_videos FROM authenticated;

-- Private bucket, 30 MB per file, video and the small preview picture only.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('swing-videos', 'swing-videos', false, 31457280,
        ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 31457280,
  allowed_mime_types = ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg'];

-- Check: should return 1 and true
SELECT count(*) AS bucket_rows, bool_and(NOT public) AS is_private FROM storage.buckets WHERE id = 'swing-videos';
