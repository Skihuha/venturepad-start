import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { loginHistoryRecordForAuthEvent } from "@/lib/login-history";

const googleUser = {
  id: "user-123",
  app_metadata: { provider: "google" },
  identities: [{ provider: "google" }],
} as unknown as User;

describe("login history records", () => {
  it("records the provider and user only after a successful sign-in", () => {
    expect(loginHistoryRecordForAuthEvent("SIGNED_IN", googleUser)).toEqual({
      user_id: "user-123",
      provider: "google",
    });
  });

  it("does not log session restoration or token refreshes as new sign-ins", () => {
    expect(loginHistoryRecordForAuthEvent("INITIAL_SESSION", googleUser)).toBeNull();
    expect(loginHistoryRecordForAuthEvent("TOKEN_REFRESHED", googleUser)).toBeNull();
  });

  it("does not record a sign-in without an authenticated user", () => {
    expect(loginHistoryRecordForAuthEvent("SIGNED_IN", null)).toBeNull();
  });
});