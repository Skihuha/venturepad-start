-- ─────────────────────────────────────────────────────────────────────────────
-- public.users mirrors auth.users for the Python API (its tables reference
-- public.users, and it reads the role from public.users.role).
-- The app's source of truth for roles is public.user_roles; keep users.role
-- equal to the user's highest role (admin > investor > advisor > founder).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.primary_app_role(_uid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((
    SELECT role::text FROM public.user_roles WHERE user_id = _uid
    ORDER BY CASE role::text WHEN 'admin' THEN 1 WHEN 'investor' THEN 2 WHEN 'advisor' THEN 3 ELSE 4 END
    LIMIT 1), 'founder')
$$;
REVOKE EXECUTE ON FUNCTION public.primary_app_role(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mirror_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.users (id, email, role, created_at)
  VALUES (NEW.id, coalesce(NEW.email, ''), public.primary_app_role(NEW.id), coalesce(NEW.created_at, now()))
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'mirror_auth_user(%): %', NEW.id, SQLERRM;  -- never block sign-up
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.mirror_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mirror_auth_user ON auth.users;
CREATE TRIGGER mirror_auth_user AFTER INSERT OR UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.mirror_auth_user();

CREATE OR REPLACE FUNCTION public.mirror_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := coalesce(NEW.user_id, OLD.user_id);
BEGIN
  UPDATE public.users SET role = public.primary_app_role(uid) WHERE id = uid;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.mirror_user_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mirror_user_role ON public.user_roles;
CREATE TRIGGER mirror_user_role AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.mirror_user_role();

-- Backfill: missing rows, then align every role.
INSERT INTO public.users (id, email, role, created_at)
SELECT a.id, coalesce(a.email, ''), public.primary_app_role(a.id), a.created_at
FROM auth.users a
ON CONFLICT (id) DO NOTHING;

UPDATE public.users u SET role = public.primary_app_role(u.id)
WHERE EXISTS (SELECT 1 FROM auth.users a WHERE a.id = u.id)
  AND u.role IS DISTINCT FROM public.primary_app_role(u.id);
