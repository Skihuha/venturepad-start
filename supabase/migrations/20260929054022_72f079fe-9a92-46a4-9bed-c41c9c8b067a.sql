REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
DROP POLICY "Public reads active articles" ON public.articles;
CREATE POLICY "Anon reads active articles" ON public.articles FOR SELECT TO anon USING (is_active);
CREATE POLICY "Users read articles" ON public.articles FOR SELECT TO authenticated USING (is_active OR public.has_role(auth.uid(),'admin'));
DROP POLICY "Public reads active events" ON public.networking_events;
CREATE POLICY "Anon reads active events" ON public.networking_events FOR SELECT TO anon USING (is_active);
CREATE POLICY "Users read events" ON public.networking_events FOR SELECT TO authenticated USING (is_active OR public.has_role(auth.uid(),'admin'));