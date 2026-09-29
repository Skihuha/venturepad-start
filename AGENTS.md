# Architecture decisions

- Data is moving from the Python API to Lovable Cloud one section at a time; migrated GET endpoints are registered in `frontend/src/lib/cloud-routes.ts` and `apiClient` serves them before calling the API — keeps page code unchanged during migration.
- The dev server proxies `/api` to the hosted Render backend (`vite.config.js`) — that backend's CORS does not allow the preview origin.
- Roles live in `public.user_roles` checked via `has_role()`; profiles/roles are created by the `handle_new_user` trigger — prevents privilege escalation.
