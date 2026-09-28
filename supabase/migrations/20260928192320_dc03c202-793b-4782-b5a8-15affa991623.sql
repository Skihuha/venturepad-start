CREATE TYPE public.app_role AS ENUM ('admin','advisor','investor','founder');

CREATE OR REPLACE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;

CREATE POLICY "Users see own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text, full_name text, avatar_url text,
  founder_type text DEFAULT 'for_profit', sector text, stage text, country text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own profile read" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "Own profile update" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE TRIGGER profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text := coalesce(NEW.raw_user_meta_data->>'role','founder');
BEGIN
  INSERT INTO public.profiles (id,email,full_name,avatar_url,sector,stage,country)
  VALUES (NEW.id, NEW.email, coalesce(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
          NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'sector', NEW.raw_user_meta_data->>'stage', NEW.raw_user_meta_data->>'country')
  ON CONFLICT (id) DO NOTHING;
  IF r NOT IN ('founder','advisor','investor') THEN r := 'founder'; END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, r::public.app_role) ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, url text, excerpt text, body text, image_url text,
  source_name text, author_name text, is_native boolean NOT NULL DEFAULT false,
  category text NOT NULL DEFAULT 'general', tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  amount_usd double precision, posted_by_name text, posted_by_role text,
  is_featured boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true,
  views_count integer NOT NULL DEFAULT 0, likes_count integer NOT NULL DEFAULT 0, read_time_minutes integer,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.articles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.articles TO authenticated;
GRANT ALL ON public.articles TO service_role;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public reads active articles" ON public.articles FOR SELECT TO anon, authenticated USING (is_active OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage articles" ON public.articles FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER articles_updated BEFORE UPDATE ON public.articles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.networking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, date_time text NOT NULL, location text NOT NULL, key_investors text,
  link text NOT NULL, tips text, category text NOT NULL DEFAULT 'mixer', confirmed_attendees text,
  is_active boolean NOT NULL DEFAULT true, event_date date, event_end_date date, registration_deadline date,
  description text, venue text, is_virtual boolean NOT NULL DEFAULT false, organizer text,
  speakers jsonb NOT NULL DEFAULT '[]'::jsonb, price_display text, source_platform text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.networking_events TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.networking_events TO authenticated;
GRANT ALL ON public.networking_events TO service_role;
ALTER TABLE public.networking_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public reads active events" ON public.networking_events FOR SELECT TO anon, authenticated USING (is_active OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage events" ON public.networking_events FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER events_updated BEFORE UPDATE ON public.networking_events FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.articles (title,url,excerpt,source_name,category,tags,amount_usd,is_featured,read_time_minutes) VALUES
('Google for Startups Accelerator: Africa — applications open','https://startup.google.com/programs/accelerator/africa/','Equity-free support, mentorship and Google Cloud credits for seed to Series A African startups.','Google','funding','["accelerator","equity-free","africa"]',NULL,true,3),
('Africa Prize for Engineering Innovation 2027','https://raeng.org.uk/africa-prize','Up to £50,000 plus 8 months of training for African engineering entrepreneurs.','Royal Academy of Engineering','funding','["grant","engineering"]',65000,false,4),
('Tony Elumelu Foundation Entrepreneurship Programme','https://www.tonyelumelufoundation.org/','$5,000 non-refundable seed capital, training and mentoring for African entrepreneurs.','TEF','funding','["grant","seed"]',5000,true,3),
('Catalyst Fund inclusive fintech & climate cohort','https://www.catalyst-fund.org/','Up to $200k investment plus venture-building support for climate-resilience startups.','BFA Global','funding','["climate","pre-seed"]',200000,false,4),
('Villgro Africa health innovation fund','https://villgroafrica.org/','Pre-seed funding and incubation for health and life-science ventures across Africa.','Villgro Africa','funding','["healthtech","incubation"]',100000,false,3),
('How African startups raised in Q2 2026','https://techcabal.com/','A breakdown of deal flow, top sectors and the investors most active this quarter.','TechCabal','general','["market","vc"]',NULL,false,6),
('Preparing your data room before a seed round','https://ventureprep.africa/','The 12 documents investors ask for first, and how to have them ready.','VenturePrep','general','["fundraising","guide"]',NULL,true,5);

INSERT INTO public.networking_events (title,date_time,location,key_investors,link,tips,category,event_date,event_end_date,registration_deadline,description,venue,is_virtual,organizer,speakers,price_display,source_platform) VALUES
('AfricArena Summit Cape Town','Nov 16–18, 2026','Cape Town, South Africa','Knife Capital, Norrsken22, Partech','https://www.africarena.com/','Book investor meetings on the app a week before.','summit','2026-11-16','2026-11-18','2026-11-01','Pan-African tech summit connecting growth-stage startups with global investors.','CTICC',false,'AfricArena','["Sarah Bernstein","Tokunboh Ishmael"]','From $250','web'),
('Africa Tech Summit Nairobi','Feb 10–11, 2027','Nairobi, Kenya','Novastar, Enza Capital','https://africatechsummit.com/','Apply for the investor showcase early.','conference','2027-02-10','2027-02-11','2027-01-15','Senior tech leaders and investors gather to shape the African tech ecosystem.','Radisson Blu Upper Hill',false,'Africa Tech Summit','["Andrew Fassnidge"]','From $300','web'),
('Founders & Funders Virtual Mixer','Oct 22, 2026 · 17:00 EAT','Online','Angel investors across Kenya, Nigeria & Ghana','https://ventureprep.africa/events','Prepare a 60-second pitch.','mixer','2026-10-22',NULL,'2026-10-20','Speed-networking session pairing founders with early-stage angels.',NULL,true,'VenturePrep','[]','Free','ventureprep'),
('GITEX Africa','Apr 2027','Marrakech, Morocco','Global VCs and corporate venture arms','https://gitexafrica.com/','Register for North Star startup track.','expo','2027-04-14','2027-04-16','2027-03-01','Africa''s largest tech and startup show.','Bab Jdid',false,'GITEX','[]','From $150','web'),
('Lagos Startup Pitch Night','Nov 5, 2026 · 18:00 WAT','Lagos, Nigeria','Ventures Platform, Microtraction','https://ventureprep.africa/events','Bring printed one-pagers.','pitch','2026-11-05',NULL,'2026-10-30','Five founders pitch to a panel of Lagos early-stage investors.','Co-Creation Hub, Yaba',false,'VenturePrep','["Kola Aina"]','Free','ventureprep');