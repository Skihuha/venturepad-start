import { describe, expect, it } from "vitest";
import { callHref, isListingUrl, officialPage } from "@/lib/opportunity-link";

describe("opportunity links", () => {
  const listed = { source_url: "https://sme-supportcentre.com/funding-opportunities/#row-12", application_url: "https://fund.org/apply" };
  it("never shows the list we read calls from", () => {
    expect(isListingUrl(listed.source_url)).toBe(true);
    expect(officialPage(listed)).toBe("https://fund.org/apply");
    expect(callHref(listed)).toBe("https://fund.org/apply");
    expect(officialPage({ source_url: listed.source_url, application_url: null })).toBeNull();
    expect(callHref({ source_url: listed.source_url, application_url: null })).toBeNull();
  });
  it("keeps a funder's own page", () => {
    const own = { source_url: "https://www.fund.org/call", application_url: "https://forms.fund.org/x" };
    expect(officialPage(own)).toBe("https://www.fund.org/call");
    expect(callHref(own)).toBe("https://forms.fund.org/x");
  });
});
