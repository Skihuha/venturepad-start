# API Versioning Policy

Every route is already mounted under `/api/v1/...` (see the
`app.include_router(..., prefix="/api/v1/...")` calls in
`backend/app/main.py`). This document is about when that `v1` would
actually need to become `v2` — the seam already exists, this is the policy
for using it.

## The default: don't version, just change it

VenturePrep has exactly one consumer of this API — its own frontend,
deployed from the same repo, on the same release cadence. There is no
third-party integration, no public API, no mobile app on a separate release
schedule depending on a specific shape staying stable. Under those
conditions, a breaking change to a response shape or a field name is not a
versioning decision — it's a normal commit that changes the backend and the
one frontend that calls it together, verified the same way every other
change in this repo is (CI, and a real browser check for anything
user-facing).

Renaming a field, changing a status code, restructuring a payload: just do
it. Versioning every internal contract change would slow down a
single-consumer API for a problem it doesn't have.

## When `/api/v2` would actually be warranted

Stand up a second version prefix only when there's a real second consumer
that can't move in lockstep with the frontend — concretely, any of:

- A public/partner API is published and external integrators depend on a
  stable contract they don't control the release timing of.
- A mobile app ships through app-store review (days of lag, can't force an
  instant update) and needs the old backend shape to keep working during
  that window.
- A breaking change needs to roll out gradually to a subset of traffic
  (e.g. a paid partner-only endpoint changing shape) rather than atomically.

None of these are true today. If one becomes true, the pattern is: add new
routes under `/api/v2/...` alongside the existing `/api/v1/...` ones
(FastAPI routers make this additive, not a rewrite), keep `v1` alive until
its known consumers have migrated, then remove it — not force every
consumer onto `v2` on day one.

## What already covers most of what versioning is for

- **Migrations** are already versioned and chained (Alembic, see
  `backend/alembic/versions/`) — schema changes have their own real
  versioning story independent of the API prefix.
- **CI** (`.github/workflows/ci.yml`) runs the backend's own test suite and
  a frontend build against every change, so a breaking change to a shared
  contract fails the build before it ships, rather than needing to be
  caught by an external consumer running against a stale version.
