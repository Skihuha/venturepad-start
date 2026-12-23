// ── gee handlers: what founders think of MyGee's answers (every query scoped to ctx.uid) ──
// After a few inserted answers the extension asks how they are. The reply is kept, and
// its reasons and note become the founder's standing wishes, read before every answer.
import { ApiError, audit, type Ctx, dbFail, track } from "../http.ts";
import * as S from "../schemas.ts";
import { parse } from "./shared.ts";
import { allow } from "../../_shared/rate-limit.ts";

export { feedbackRound } from "../../_shared/gee/feedback.ts";

export async function answerFeedback(ctx: Ctx) {
  const b = parse(S.AnswerFeedbackBody, ctx.body);
  if (!(await allow(ctx.admin, { key: `hour:gee-feedback:${ctx.uid}`, limit: 10, windowS: 3600 }))) throw new ApiError(429, "rate_limited", "That's a lot of feedback for one hour. Try again later.");
  const note = b.note?.trim() || null;
  const { error } = await ctx.admin.from("gee_answer_feedback").insert({ user_id: ctx.uid, verdict: b.verdict, reasons: b.reasons, note, answer_ids: b.answer_ids });
  dbFail(ctx, "feedback.insert", error);
  // the reasons and note become standing wishes; "spot on" with nothing said keeps the old ones
  if (b.reasons.length || note) {
    const { data: cur } = await ctx.admin.from("gee_answer_wishes").select("reasons,wishes").eq("user_id", ctx.uid).maybeSingle();
    const reasons = [...new Set([...(cur?.reasons ?? []), ...b.reasons])]
      // the opposite wish replaces the old one
      .filter((r) => !(r === "too_long" && b.reasons.includes("too_short")) && !(r === "too_short" && b.reasons.includes("too_long")));
    const { error: e2 } = await ctx.admin.from("gee_answer_wishes").upsert({ user_id: ctx.uid, reasons, wishes: note ?? cur?.wishes ?? null, updated_at: new Date().toISOString() });
    dbFail(ctx, "wishes.upsert", e2);
  }
  await audit(ctx, "answer_feedback", "gee_answer_feedback", null, { verdict: b.verdict, reasons: b.reasons, note: !!note });
  await track(ctx, "gee_feedback", { verdict: b.verdict });
  return { ok: true, wishes: await wishesOf(ctx) };
}

async function wishesOf(ctx: Ctx) {
  const { data } = await ctx.admin.from("gee_answer_wishes").select("reasons,wishes,updated_at").eq("user_id", ctx.uid).maybeSingle();
  return { reasons: data?.reasons ?? [], wishes: data?.wishes ?? "", updated_at: data?.updated_at ?? null };
}

export async function getWishes(ctx: Ctx) {
  return await wishesOf(ctx);
}

export async function putWishes(ctx: Ctx) {
  const b = parse(S.WishesBody, ctx.body);
  const wishes = b.wishes.trim() || null;
  if (!b.reasons.length && !wishes) {
    const { error } = await ctx.admin.from("gee_answer_wishes").delete().eq("user_id", ctx.uid);
    dbFail(ctx, "wishes.delete", error);
  } else {
    const { error } = await ctx.admin.from("gee_answer_wishes").upsert({ user_id: ctx.uid, reasons: [...new Set(b.reasons)], wishes, updated_at: new Date().toISOString() });
    dbFail(ctx, "wishes.upsert", error);
  }
  await audit(ctx, "answer_wishes", "gee_answer_wishes", null, { reasons: b.reasons, note: !!wishes });
  return await wishesOf(ctx);
}
