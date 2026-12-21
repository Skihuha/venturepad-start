// ── gee: route handlers ─────────────────────────────────────────────────────
// Every query is scoped to ctx.uid (the verified user). Ids from the browser are
// only ever used together with that scope, so another founder's id finds nothing.

// The handlers live by area in ./handlers/; this file re-exports the route handlers.
export * from "./handlers/auth.ts";
export * from "./handlers/opportunities.ts";
export * from "./handlers/applications.ts";
export * from "./handlers/vault.ts";
export * from "./handlers/memory.ts";
export * from "./handlers/documents.ts";
export * from "./handlers/rooms.ts";
export * from "./handlers/tracking.ts";
export * from "./handlers/facts.ts";
export * from "./handlers/feedback.ts";
export * from "./handlers/investors.ts";
export * from "./handlers/capture.ts";
export * from "./handlers/voice.ts";
export * from "./handlers/team.ts";
