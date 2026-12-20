import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanCompany, companyPrompt, guessDomains, homeIsCompany, pickWebsite, quoteIn, siteDescription, withSiteFacts, type EnrichRow, type Source } from "./company-enrich.ts";

const row: EnrichRow = { id: "c1", name: "Shamba Pride", slug: "shamba-pride", website: null, domain: null, hq_country: null, sectors: ["Agritech"], urls: [] };
const article: Source = { label: "article", url: "https://news.test/a", text:
  "Kenyan agri-tech startup Shamba Pride has raised $3.7M. Founded in 2019 by Samuel Kiara, the Nairobi-based company connects smallholder farmers to agro-dealers. " +
  "Its co-founder and CEO, a woman who started out as a vet, said she wants to reach 1 million farmers. The company has 85 employees and operates in Kenya and Uganda." };
const site: Source = { label: "website", url: "https://shambapride.com", text: "Shamba Pride is a B2B2C platform that sells inputs through agro-dealers on commission." };

Deno.test("website: the company's own link, not the news site or a social network", () => {
  const html = `<a href="https://news.test/other">x</a><a href="https://www.linkedin.com/company/shambapride">li</a><a href="https://www.shambapride.com/about">site</a>`;
  assertEquals(pickWebsite("Shamba Pride", html, "https://news.test/a"), "https://shambapride.com");
  assertEquals(pickWebsite("Shamba Pride", `<a href="https://other.co">x</a>`, "https://news.test/a"), null);
});

Deno.test("quotes must be in the text", () => {
  assert(quoteIn("Founded in 2019 by Samuel Kiara", article.text));
  assert(!quoteIn("Founded in 2018", article.text));
  assert(!quoteIn("2019", article.text), "too short to count");
});

Deno.test("facts are kept only with their words, from allowed lists", () => {
  const raw = {
    website: "https://shambapride.com", one_liner: "x", description: "Connects farmers to agro-dealers.",
    facts: [
      { field: "what_it_does", value: "Connects smallholder farmers to agro-dealers", quote: "connects smallholder farmers to agro-dealers", source: "article" },
      { field: "founded_year", value: "2019", quote: "Founded in 2019 by Samuel Kiara", source: "article" },
      { field: "city", value: "Nairobi", quote: "the Nairobi-based company", source: "article" },
      { field: "business_model", value: "B2B2C", quote: "Shamba Pride is a B2B2C platform", source: "website" },
      { field: "customers", value: "farmers, merchants, aliens", quote: "connects smallholder farmers to agro-dealers", source: "article" },
      { field: "revenue_model", value: "commission", quote: "sells inputs through agro-dealers on commission", source: "website" },
      { field: "women_led", value: "true", quote: "a woman who started out as a vet", source: "article" },
      { field: "employee_count", value: "85", quote: "The company has 85 employees", source: "article" },
      { field: "countries", value: "KE, UG", quote: "operates in Kenya and Uganda", source: "article" },
      { field: "hq_country", value: "ke", quote: "Kenyan agri-tech startup Shamba Pride", source: "article" },
      { field: "impact", value: "climate", quote: "words that are not in the article at all", source: "article" },
    ],
    founders: [{ name: "Samuel Kiara", role: "Founder", quote: "Founded in 2019 by Samuel Kiara", source: "article" }, { name: "Jane Doe", quote: "Jane Doe leads it", source: "article" }],
  };
  const a = cleanCompany(raw, row, [article, site]);
  assertEquals(a.one_liner, "Connects smallholder farmers to agro-dealers");
  assertEquals([a.founded_year, a.city, a.business_model, a.hq_country, a.employee_count], [2019, "Nairobi", "b2b2c", "KE", 85]);
  assertEquals(a.customers, ["farmers", "merchants"]);
  assertEquals(a.revenue_models, ["commission"]);
  assertEquals(a.countries, ["KE", "UG"]);
  assertEquals(a.women_led, true);
  assertEquals(a.impact, [], "a quote not in the text drops the fact");
  assertEquals(a.website, "https://shambapride.com");
  assertEquals(a.founders, [{ name: "Samuel Kiara", role: "Founder" }]);
  assertEquals(a.facts.find((f) => f.field === "business_model")?.source_url, "https://shambapride.com");
});

Deno.test("women-led never from a name; wrong year and unknown fields dropped", () => {
  const a = cleanCompany({ facts: [
    { field: "women_led", value: "true", quote: "Founded in 2019 by Samuel Kiara", source: "article" },
    { field: "founded_year", value: "2018", quote: "Founded in 2019 by Samuel Kiara", source: "article" },
    { field: "valuation", value: "$50M", quote: "has raised $3.7M. Founded in 2019", source: "article" },
  ] }, row, [article]);
  assertEquals([a.women_led, a.founded_year, a.facts.length], [null, null, 0]);
  assertEquals(a.description, null, "no description without a backed one-liner");
  assertEquals(a.website, null, "no website the texts don't show");
});

Deno.test("prompt fences the texts", () => {
  const p = companyPrompt(row, [article]);
  assert(p.user.includes("company: Shamba Pride"));
  assert(p.user.includes("https://news.test/a"));
});

Deno.test("guessDomains: likely homepages, none for short names", () => {
  assertEquals(guessDomains("Port443", "ZA"), ["https://port443.com", "https://port443.co.za", "https://port443.africa", "https://port443.co", "https://port443.io"]);
  assertEquals(guessDomains("Leta", "KE"), []);
  assertEquals(guessDomains("Tawfeer Market Ltd", "EG")[0], "https://tawfeermarket.com");
});

Deno.test("homeIsCompany: name in the title and a place in the text", () => {
  const page = (title: string, body: string) => `<html><head><title>${title}</title></head><body>${body}</body></html>`;
  assertEquals(homeIsCompany("Port443", page("Port443 | Security automation", "Based in Johannesburg, South Africa"), ["South Africa"]), true);
  assertEquals(homeIsCompany("Port443", page("Port443", "Security for Ohio businesses"), ["South Africa"]), false);
  assertEquals(homeIsCompany("Port443", page("Domain for sale", "port443 africa"), ["South Africa"]), false);
});

Deno.test("siteDescription: the homepage's own words, not filler", () => {
  assertEquals(siteDescription(`<meta name="description" content="Port443 builds security automations &amp; integrations for African banks.">`),
    "Port443 builds security automations & integrations for African banks.");
  assertEquals(siteDescription(`<meta content="Cold storage for farmers across Kenya and Uganda" name="description">`), "Cold storage for farmers across Kenya and Uganda");
  assertEquals(siteDescription(`<meta property="og:description" content="Just another WordPress site">`), null);
  assertEquals(siteDescription(`<title>x</title>`), null);
});

Deno.test("withSiteFacts: keeps the found website and fills what it does from the homepage", () => {
  const empty = cleanCompany({}, row, [article]);
  const a = withSiteFacts(empty, row, "https://www.shambapride.com", "Shamba Pride connects farmers to quality inputs through agro-dealers.", "https://shambapride.com");
  assertEquals(a.website, "https://shambapride.com");
  assertEquals(a.one_liner, "Shamba Pride connects farmers to quality inputs through agro-dealers.");
  assertEquals(a.facts.at(-1)?.source_url, "https://shambapride.com");
  // A website already on file is never replaced; a one-liner from the model wins.
  const b = withSiteFacts({ ...empty, one_liner: "From the article" }, { ...row, website: "https://old.test" }, "https://new.test", "Some description of five words here", "https://new.test");
  assertEquals(b.website, null);
  assertEquals(b.one_liner, "From the article");
});
