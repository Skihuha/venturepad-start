-- Advisor Portal Tables
-- Created: 2026-11-15
-- These tables power the Advisor Marketplace, Escrow payments, Workspaces, Chat, Deliverables, and Reviews.

-- ============================================================
-- 1. ADVISOR REQUESTS (JOBS)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.advisor_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  founder_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  advisor_id TEXT NOT NULL,
  service_type TEXT NOT NULL,
  description TEXT NOT NULL,
  price_usd NUMERIC(10,2) DEFAULT 0,
  turnaround_tier TEXT DEFAULT 'standard',
  vault_file_ids JSONB DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'review_pending' CHECK (status IN ('pending', 'review_pending', 'review_accepted', 'in_progress', 'delivered', 'revision_requested', 'completed', 'declined', 'disputed')),
  payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('pending', 'unpaid', 'held', 'transferred', 'refunded')),
  payment_method TEXT,
  payment_reference TEXT,
  payment_provider TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 2. ADVISOR MESSAGES (WORKSPACE CHAT)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.advisor_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.advisor_requests(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL DEFAULT 'founder' CHECK (sender_role IN ('founder', 'advisor', 'system')),
  content TEXT NOT NULL,
  file_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 3. ADVISOR DELIVERABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.advisor_deliverables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.advisor_requests(id) ON DELETE CASCADE,
  title TEXT,
  description TEXT,
  deliverable_type TEXT NOT NULL DEFAULT 'file' CHECK (deliverable_type IN ('loom_video', 'video_file', 'voice_note', 'link', 'file')),
  loom_url TEXT,
  video_url TEXT,
  voice_url TEXT,
  file_url TEXT,
  status TEXT NOT NULL DEFAULT 'delivered' CHECK (status IN ('pending', 'delivered', 'submitted', 'accepted', 'revision_requested')),
  revision_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 4. ADVISOR REVIEWS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.advisor_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.advisor_requests(id) ON DELETE CASCADE,
  founder_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  advisor_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  review_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 5. ADVISOR TRANSACTIONS (ESCROW)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.advisor_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.advisor_requests(id) ON DELETE CASCADE,
  amount_usd NUMERIC(10,2) NOT NULL,
  payment_method TEXT NOT NULL,
  reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'transferred', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 6. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS advisor_requests_founder_idx ON public.advisor_requests (founder_id);
CREATE INDEX IF NOT EXISTS advisor_requests_advisor_idx ON public.advisor_requests (advisor_id);
CREATE INDEX IF NOT EXISTS advisor_requests_status_idx ON public.advisor_requests (status);
CREATE INDEX IF NOT EXISTS advisor_messages_request_idx ON public.advisor_messages (request_id);
CREATE INDEX IF NOT EXISTS advisor_deliverables_request_idx ON public.advisor_deliverables (request_id);
CREATE INDEX IF NOT EXISTS advisor_reviews_advisor_idx ON public.advisor_reviews (advisor_id);
CREATE INDEX IF NOT EXISTS advisor_transactions_ref_idx ON public.advisor_transactions (reference);

-- ============================================================
-- 7. TRIGGERS
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_advisor_requests_updated_at ON public.advisor_requests;
CREATE TRIGGER set_advisor_requests_updated_at
  BEFORE UPDATE ON public.advisor_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_advisor_deliverables_updated_at ON public.advisor_deliverables;
CREATE TRIGGER set_advisor_deliverables_updated_at
  BEFORE UPDATE ON public.advisor_deliverables
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- 8. ROW LEVEL SECURITY (RLS)
-- ============================================================

ALTER TABLE public.advisor_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advisor_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advisor_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advisor_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advisor_transactions ENABLE ROW LEVEL SECURITY;

-- Advisor Requests RLS
CREATE POLICY "advisor_requests_insert" ON public.advisor_requests FOR INSERT WITH CHECK (true);
CREATE POLICY "advisor_requests_select" ON public.advisor_requests FOR SELECT USING (true);
CREATE POLICY "advisor_requests_update" ON public.advisor_requests FOR UPDATE USING (true);

-- Advisor Messages RLS
CREATE POLICY "advisor_messages_insert" ON public.advisor_messages FOR INSERT WITH CHECK (true);
CREATE POLICY "advisor_messages_select" ON public.advisor_messages FOR SELECT USING (true);

-- Advisor Deliverables RLS
CREATE POLICY "advisor_deliverables_insert" ON public.advisor_deliverables FOR INSERT WITH CHECK (true);
CREATE POLICY "advisor_deliverables_select" ON public.advisor_deliverables FOR SELECT USING (true);
CREATE POLICY "advisor_deliverables_update" ON public.advisor_deliverables FOR UPDATE USING (true);

-- Advisor Reviews RLS
CREATE POLICY "advisor_reviews_insert" ON public.advisor_reviews FOR INSERT WITH CHECK (true);
CREATE POLICY "advisor_reviews_select" ON public.advisor_reviews FOR SELECT USING (true);

-- Advisor Transactions RLS
CREATE POLICY "advisor_transactions_insert" ON public.advisor_transactions FOR INSERT WITH CHECK (true);
CREATE POLICY "advisor_transactions_select" ON public.advisor_transactions FOR SELECT USING (true);
