-- ─────────────────────────────────────────────────────────────────────────────
-- Vee chat history, stored per signed-in user (replaces browser localStorage,
-- which leaked one user's chat to the next person on the same browser).
--
-- Messages are written ONLY by the `vee-chat` Edge Function (service role), so
-- a client can't forge assistant replies or bypass the rate limit. Users can
-- read and delete their own history.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.vee_conversations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vee_conversations_user_idx ON public.vee_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.vee_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.vee_conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role            text NOT NULL CHECK (role IN ('user', 'assistant')),
  content         text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 8000),
  page            text,
  escalate        boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vee_messages_conv_idx ON public.vee_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS vee_messages_user_idx ON public.vee_messages (user_id, created_at DESC);

GRANT SELECT, DELETE ON public.vee_conversations TO authenticated;
GRANT SELECT, DELETE ON public.vee_messages TO authenticated;
GRANT ALL ON public.vee_conversations TO service_role;
GRANT ALL ON public.vee_messages TO service_role;

ALTER TABLE public.vee_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vee_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own conversations read" ON public.vee_conversations;
CREATE POLICY "Own conversations read" ON public.vee_conversations FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own conversations delete" ON public.vee_conversations;
CREATE POLICY "Own conversations delete" ON public.vee_conversations FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Own messages read" ON public.vee_messages;
CREATE POLICY "Own messages read" ON public.vee_messages FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own messages delete" ON public.vee_messages;
CREATE POLICY "Own messages delete" ON public.vee_messages FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS vee_conversations_updated ON public.vee_conversations;
CREATE TRIGGER vee_conversations_updated BEFORE UPDATE ON public.vee_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
