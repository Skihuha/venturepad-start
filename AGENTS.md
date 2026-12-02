# Architecture decisions

- Data is moving from the Python API to Lovable Cloud one section at a time; migrated GET endpoints are registered in `frontend/src/lib/cloud-routes.ts` and `apiClient` serves them before calling the API — keeps page code unchanged during migration.
- The dev server proxies `/api` to the hosted Render backend (`vite.config.js`) — that backend's CORS does not allow the preview origin.
- Roles live in `public.user_roles` checked via `has_role()`; profiles/roles are created by the `handle_new_user` trigger — prevents privilege escalation.
- The signed-in user's profile and role come from Supabase (`get_me()` → `profiles` + `user_roles`, via the `/auth/me` cloud route) — sign-in must not depend on the Python API.
- App-reported successful sign-ins are stored in `public.login_history`; RLS limits users to their own rows and lets admins read all, keeping review inside Supabase without exposing auth internals.
- **Backend = our own Supabase project `bujqxjqwhrisugtipdfn` (VentureprepStart), NOT Lovable Cloud.** All users, data, Edge Functions, auth email (SMTP) and Google OAuth live there; Lovable Cloud has none of it. Do not switch `frontend/src/lib/backend-config.ts` or `frontend/src/lib/supabase.ts` to Lovable Cloud, do not add Lovable's preview auth storage or broker to the client, and do not "align" auth with Lovable Cloud. Schema changes go in `supabase/migrations/` and deploy via `.github/workflows/supabase-deploy.yml`.
- Google sign-in uses Supabase's own OAuth. Inside Lovable's editor preview (an iframe) Google returns "403. That's an error" for any page in a frame; `lib/google-auth.ts` handles this by navigating the top-level tab. That 403 is not a backend mismatch.
