// ── gee handlers: team seat (every query scoped to ctx.uid) ──────────────────
// A founder invites up to 2 co-founders with one-time codes. A member writes from
// the owner's Founder Vault (read-only: files and facts are changed by the owner),
// keeps their own answers and applications, and uses their own free uses or package.
import { ApiError, audit, type Ctx, dbFail, type Row, uuidParam } from "../http.ts";
import * as S from "../schemas.ts";
import { parse } from "./shared.ts";

const MAX_MEMBERS = 2;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

export function newCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const c = Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
export async function codeHash(code: string): Promise<string> {
  const norm = code.toUpperCase().replace(/[^A-Z2-9]/g, "");
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`gee-team:${norm}`));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}

async function names(ctx: Ctx, ids: string[]): Promise<Map<string, string | null>> {
  if (!ids.length) return new Map();
  const { data } = await ctx.admin.from("profiles").select("id,full_name").in("id", ids);
  return new Map((data ?? []).map((p: Row) => [p.id, p.full_name ?? null]));
}

export async function teamView(ctx: Ctx) {
  if (ctx.team) {
    const { data: me } = await ctx.admin.from("gee_team").select("id").eq("member_id", ctx.uid).is("revoked_at", null).maybeSingle();
    return { role: "member", id: me?.id ?? null, owner: { name: ctx.team.owner_name }, members: [] };
  }
  const { data, error } = await ctx.admin.from("gee_team").select("id,member_id,label,expires_at,accepted_at").eq("owner_id", ctx.uid).is("revoked_at", null).order("created_at");
  dbFail(ctx, "team.list", error);
  const rows = (data ?? []).filter((r: Row) => r.accepted_at || Date.parse(r.expires_at) > Date.now());
  const n = await names(ctx, rows.map((r: Row) => r.member_id).filter(Boolean));
  return {
    role: rows.some((r: Row) => r.accepted_at) ? "owner" : "solo",
    max_members: MAX_MEMBERS,
    members: rows.map((r: Row) => ({ id: r.id, status: r.accepted_at ? "member" : "invited", name: r.member_id ? n.get(r.member_id) ?? null : null, label: r.label, expires_at: r.accepted_at ? null : r.expires_at })),
  };
}

export async function teamInvite(ctx: Ctx) {
  const b = parse(S.TeamInviteBody, ctx.body);
  if (ctx.team) throw new ApiError(409, "team_member", "You're in someone else's MyGee team, so you can't invite people to your own.");
  const { data: live, error } = await ctx.admin.from("gee_team").select("id,accepted_at,expires_at").eq("owner_id", ctx.uid).is("revoked_at", null);
  dbFail(ctx, "team.count", error);
  const active = (live ?? []).filter((r: Row) => r.accepted_at || Date.parse(r.expires_at) > Date.now());
  if (active.length >= MAX_MEMBERS) throw new ApiError(409, "team_full", `A MyGee team has up to ${MAX_MEMBERS} co-founders. Remove one or cancel an invite first.`);
  const code = newCode();
  const { data, error: ie } = await ctx.admin.from("gee_team").insert({ owner_id: ctx.uid, code_hash: await codeHash(code), label: b.label ?? null }).select("id,expires_at").single();
  dbFail(ctx, "team.invite", ie);
  await audit(ctx, "team_invite", "gee_team", data!.id);
  // the code is shown once; only its hash is stored
  return { id: data!.id, code, expires_at: data!.expires_at, note: "Share this code with your co-founder. It works once, for 7 days. They'll write from your Founder Vault but can't change it." };
}

export async function teamJoin(ctx: Ctx) {
  const b = parse(S.TeamJoinBody, ctx.body);
  if (ctx.team) throw new ApiError(409, "already_in_team", "You're already in a MyGee team. Leave it first.");
  const { data: own } = await ctx.admin.from("gee_team").select("id").eq("owner_id", ctx.uid).not("accepted_at", "is", null).is("revoked_at", null).limit(1);
  if (own?.length) throw new ApiError(409, "has_team", "You have co-founders in your own MyGee team. Remove them first to join another.");
  const { data: inv, error } = await ctx.admin.from("gee_team").select("id,owner_id,expires_at,accepted_at,revoked_at").eq("code_hash", await codeHash(b.code)).maybeSingle();
  dbFail(ctx, "team.find", error);
  if (!inv || inv.revoked_at || inv.accepted_at || Date.parse(inv.expires_at) <= Date.now()) throw new ApiError(404, "invalid_code", "That code isn't valid. Codes work once and for 7 days; ask for a new one.");
  if (inv.owner_id === ctx.uid) throw new ApiError(409, "own_code", "That's your own invite code. Send it to your co-founder.");
  // accepted only if still unaccepted: two people can't use one code
  const { data: took, error: ue } = await ctx.admin.from("gee_team").update({ member_id: ctx.uid, accepted_at: new Date().toISOString() })
    .eq("id", inv.id).is("accepted_at", null).is("revoked_at", null).select("id").maybeSingle();
  dbFail(ctx, "team.join", ue);
  if (!took) throw new ApiError(404, "invalid_code", "That code was just used. Ask for a new one.");
  await audit(ctx, "team_join", "gee_team", inv.id);
  const n = await names(ctx, [inv.owner_id]);
  return { ok: true, owner: { name: n.get(inv.owner_id) ?? null } };
}

export async function teamRemove(ctx: Ctx) {
  const id = uuidParam(ctx.params[0], "That team entry");
  const { data: row, error } = await ctx.admin.from("gee_team").select("id,owner_id,member_id").eq("id", id).is("revoked_at", null).maybeSingle();
  dbFail(ctx, "team.get", error);
  // the owner can remove anyone in their team; a member can only leave
  if (!row || (row.owner_id !== ctx.uid && row.member_id !== ctx.uid)) throw new ApiError(404, "not_found", "That team entry wasn't found.");
  const { error: ue } = await ctx.admin.from("gee_team").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  dbFail(ctx, "team.remove", ue);
  await audit(ctx, row.owner_id === ctx.uid ? "team_remove" : "team_leave", "gee_team", id);
  return { ok: true };
}
