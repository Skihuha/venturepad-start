// ── gee: OpenAPI 3.1 document generated from the route table and zod schemas ─
import { zodToJsonSchema } from "npm:zod-to-json-schema@3.23.5";
import * as S from "./schemas.ts";

interface RouteLike { method: string; path: string; access: string; summary: string; body?: string; noSession?: boolean; upload?: boolean }

const ACCESS_NOTE: Record<string, string> = {
  open: "Signed-in founder; works whatever their package (history, deletes, revoking links).",
  premium: "Needs a VenturePrep package that includes MyGee. Uses no MyGee answers.",
  metered: "Needs a package that includes MyGee with uses left; takes one use (refunded if the AI step fails).",
};

export function openapi(routes: RouteLike[]) {
  const paths: Record<string, Record<string, unknown>> = {};
  const schemas: Record<string, unknown> = {};
  for (const rt of routes) {
    if (rt.body && !schemas[rt.body]) {
      const z = (S as Record<string, unknown>)[rt.body];
      if (z) schemas[rt.body] = zodToJsonSchema(z as never, { target: "openApi3", $refStrategy: "none" });
    }
    const params = [...rt.path.matchAll(/\{([a-z_]+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string", format: "uuid" } }));
    const headers = rt.noSession ? [] : [{ name: "X-Gee-Session", in: "header", required: true, schema: { type: "string", format: "uuid" }, description: "From POST /v1/auth/session" }];
    const idem = ["POST"].includes(rt.method) && /analyse$|generate-answer|share$/.test(rt.path)
      ? [{ name: "Idempotency-Key", in: "header", required: false, schema: { type: "string", minLength: 8, maxLength: 100 } }] : [];
    (paths[rt.path] ??= {})[rt.method.toLowerCase()] = {
      summary: rt.summary,
      description: ACCESS_NOTE[rt.access],
      "x-access": rt.access,
      security: [{ bearer: [] }],
      parameters: [...params, ...headers, ...idem],
      ...(rt.upload ? { requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["file"], properties: rt.path.startsWith("/v1/voice/") ? {
        file: { type: "string", format: "binary", description: "Audio (webm/ogg/mp4); up to 3 MB" },
        language: { type: "string", enum: ["en", "fr", "pt", "sw", "ar"], description: "Language spoken, if known" } } : {
        file: { type: "string", format: "binary", description: "PDF, PPTX, DOCX, XLSX, CSV, TXT or MD; up to 20 MB" },
        slot: { type: "string", enum: ["pitch_deck", "financial_model", "cap_table", "other"] },
        replace_id: { type: "string", format: "uuid", description: "Vault file this is a new version of" } } } } } } } : {}),
      ...(rt.body ? { requestBody: { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${rt.body}` } } } } } : {}),
      responses: {
        "200": { description: "OK" },
        "400": { $ref: "#/components/responses/Error" }, "401": { $ref: "#/components/responses/Error" },
        "402": { $ref: "#/components/responses/Error" }, "403": { $ref: "#/components/responses/Error" },
        "404": { $ref: "#/components/responses/Error" }, "429": { $ref: "#/components/responses/Error" },
        "503": { $ref: "#/components/responses/Error" },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "MyGee API (VenturePrep)", version: "1.0.0", description: "Backend for the MyGee browser extension. Base: <SUPABASE_URL>/functions/v1/gee" },
    servers: [{ url: "/functions/v1/gee" }],
    paths,
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "Supabase Auth access token" } },
      schemas: { ...schemas, Error: { type: "object", required: ["error", "code", "request_id"], properties: { error: { type: "string" }, code: { type: "string" }, request_id: { type: "string" }, account_state: { type: "string" } } } },
      responses: { Error: { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } },
    },
  };
}
