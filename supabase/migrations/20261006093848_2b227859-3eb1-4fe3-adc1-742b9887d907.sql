CREATE TABLE public.advisors (
  id text PRIMARY KEY,
  user_id uuid,
  full_name text NOT NULL,
  bio text NOT NULL DEFAULT '',
  expertise jsonb NOT NULL DEFAULT '[]'::jsonb,
  rating double precision NOT NULL DEFAULT 0,
  jobs_completed integer NOT NULL DEFAULT 0,
  review_price_usd double precision NOT NULL DEFAULT 0,
  verified boolean NOT NULL DEFAULT false,
  geography text,
  availability_status text NOT NULL DEFAULT 'available',
  avatar_url text,
  linkedin_url text,
  min_founder_score integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.advisors TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.advisors TO authenticated;
GRANT ALL ON public.advisors TO service_role;
ALTER TABLE public.advisors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone reads active advisors" ON public.advisors FOR SELECT TO anon, authenticated USING (is_active OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage advisors" ON public.advisors FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER advisors_updated BEFORE UPDATE ON public.advisors FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.user_credits (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  balance integer NOT NULL DEFAULT 50,
  lifetime_spent integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.user_credits TO authenticated;
GRANT ALL ON public.user_credits TO service_role;
ALTER TABLE public.user_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own credits read" ON public.user_credits FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount integer NOT NULL,
  description text NOT NULL,
  feature text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.credit_transactions TO authenticated;
GRANT ALL ON public.credit_transactions TO service_role;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own transactions read" ON public.credit_transactions FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL DEFAULT 'info',
  title text NOT NULL,
  message text NOT NULL DEFAULT '',
  read boolean NOT NULL DEFAULT false,
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own notifications read" ON public.notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Own notifications update" ON public.notifications FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Welcome credits + notification for every new user, and backfill existing users
CREATE OR REPLACE FUNCTION public.handle_new_user_extras()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_credits (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.credit_transactions (user_id, amount, description, feature)
    VALUES (NEW.id, 50, 'Welcome bonus — 50 free VenturePrepCredits', 'signup_bonus');
  INSERT INTO public.notifications (user_id, type, title, message, link)
    VALUES (NEW.id, 'welcome', 'Welcome to VenturePrep', 'Start with your Founder DNA diagnostic to build your roadmap.', '/agent0');
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_extras() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_profile_created_extras AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_extras();

INSERT INTO public.user_credits (user_id) SELECT id FROM public.profiles ON CONFLICT DO NOTHING;
INSERT INTO public.credit_transactions (user_id, amount, description, feature)
  SELECT id, 50, 'Welcome bonus — 50 free VenturePrepCredits', 'signup_bonus' FROM public.profiles;

INSERT INTO public.advisors (id, full_name, bio, expertise, rating, jobs_completed, review_price_usd, verified, geography, availability_status, avatar_url, min_founder_score) VALUES
('ai-deck-architect','Deck Architect AI (Instant)','Our brutally honest AI agent trained on thousands of VC pitch decks. Get an immediate, slide-by-slide audit without the 7-day wait.','["Pitch Decks","Instant Review","Brutal Honesty"]',5.0,1204,49,true,'Global','available','https://api.dicebear.com/7.x/bottts/svg?seed=deckarchitect',0),
('fa1','Amara Osei-Bonsu','Former VC analyst at Helios Investment Partners. Helped 40+ African startups close their seed rounds.','["Pitch Decks","Fundraising Strategy","Investor Relations"]',4.9,41,350,true,'Pan-Africa','available','https://i.pravatar.cc/150?u=amara',80),
('fa2','Zainab Musa','CFO background at two fintech exits. Specialist in DFI/grant applications and impact reporting.','["Financial Modeling","Due Diligence","Grant Writing"]',4.8,28,400,true,'West Africa','available','https://i.pravatar.cc/150?u=zainab',80),
('fa3','David Kamau','Built distribution networks in 12 African markets. Current advisor to Catalyst Impact Ventures portfolio.','["Go-To-Market","Africa Market Entry","Distribution"]',4.7,35,300,true,'East Africa','busy','https://i.pravatar.cc/150?u=david',0),
('fa4','Fatima Al-Hassan','10 years in impact investing across MENA and Sub-Saharan Africa. Deep network in DFI/development finance.','["Impact Investing","Due Diligence Prep","Fundraising Strategy"]',4.8,22,375,true,'MENA / Pan-Africa','available','https://i.pravatar.cc/150?u=fatima',0),
('fa5','Chukwuemeka Obi','Serial founder with two exits. Now mentors B2B SaaS and fintech founders on product-market fit and Series A preparation.','["Product Strategy","Series A Prep","B2B SaaS"]',4.9,19,325,true,'Nigeria / West Africa','available','https://i.pravatar.cc/150?u=chukwu',80);