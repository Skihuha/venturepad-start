import { describe, expect, it } from "vitest";
import { toApiError } from "@/lib/api-client";

describe("toApiError: one error shape", () => {
  it("keeps the browser-route shape and adds error", () => {
    expect(toApiError({ detail: "Add a title.", status_code: 400 })).toMatchObject({ detail: "Add a title.", error: "Add a title.", status_code: 400 });
  });
  it("reads an Edge Function body and keeps its code", () => {
    expect(toApiError({ error: "Admins only", code: "forbidden", status: 403 })).toMatchObject({ detail: "Admins only", code: "forbidden", status_code: 403 });
  });
  it("turns a thrown Error into a message", () => {
    expect(toApiError(new Error("boom"))).toMatchObject({ detail: "boom", status_code: 500 });
  });
  it("never returns an empty message", () => {
    expect(toApiError(null).detail.length).toBeGreaterThan(0);
  });
});
