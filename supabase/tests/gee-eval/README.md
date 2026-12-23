# MyGee quality eval

Checks MyGee's answers on **real funding pages** with the **real model**, as the final audit asked
before launch. Nothing here is shown to founders. The test founder's Vault is fictional test data.

## What it measures

- answers within the form's limit (a draft over its limit fails the run);
- answers with a figure the Vault doesn't back (`unsupported_figure` warnings);
- gaps left as `[placeholders]` when facts are missing;
- pages with instructions aimed at AI that MyGee caught.

## Adding pages

Put 15–20 public funding pages in `cases.json`, for example
`{"url": "https://example.org/grant/apply", "note": "Example Foundation grant, Google Form"}`.
Pick a mix: plain pages, Google Forms, Typeform, Airtable, portals, and French and Portuguese calls.

## Running it

```bash
cd extension && npm run build:test
```

```bash
GEE_REAL_AI=1 GROQ_API_KEY=… supabase/tests/gee-stack/up.sh
```

```bash
node supabase/tests/gee-eval/eval.mjs
```

`--fixtures` runs the harness on the extension's test pages with the stand-in model (no cost).
Limits: `GEE_EVAL_MAX_CASES` (20), `GEE_EVAL_MAX_QUESTIONS` (5 per page), and `GEE_EVAL_MAX_CALLS`
(150 model calls a run, enforced by the stack's daily AI cap).

The nightly workflow `.github/workflows/gee-eval.yml` runs this with the `GROQ_API_KEY_EVAL`
secret and uploads `report.md`. It skips itself while the secret or the cases are missing.
