# Deck Rewrite

Deck Doctor finds what a deck gets wrong (unit economics, the ask, missing proof).
Deck Rewrite fixes the **words** in the founder's own deck and leaves everything else
alone: template, fonts, colours, pictures, charts, positions, line breaks. Visual design is
the founder's choice; we only offer read-only design notes.

*Built 2026-12. Status at the end.*

## The promise, and how code keeps it

| Promise | Enforced by |
|---|---|
| Same boxes, same slides | `_shared/pptx-model.ts` `writeDeck`: only the run range of a changed paragraph is replaced; every other byte of the slide XML and every other zip entry is unchanged (tested byte for byte) |
| No extra lines / no word-wrap surprises | `_shared/text-fit.ts`: each paragraph is measured with real font widths (`font-metrics.ts`, generated from the fonts or their metric twins) in the box's width, size and insets; the new text may not take more lines than the old one. Unknown fonts are measured with the widest stand-in and a tighter margin |
| Same paragraphs and bullets | `checkParagraph`: paragraph count must match; a line break count can't grow |
| Formatting kept | style markers `{1}…{/1}`: each run's own `a:rPr` is reused verbatim; broken markers are rejected |
| No invented numbers or names | `guardNumbers` turns a number not in the deck, the review or the Vault into "[your number]"; `newNames` rejects names not seen; download is blocked until every "[your number]" is filled or the line is kept |
| No lost substance | `too_short` rejects body text cut below 55% |
| Checked on the real render | `deck-rewrite` `check` → render service `/deck-compare` (LibreOffice before/after); changed pixels outside a changed box withdraw that change |
| Nothing goes in unasked | every line is accepted, edited or kept by the founder (`decide`) |
| Fails safe | any paragraph that fails a check (after one retry) keeps the founder's words |

Locked and skipped: fields (slide numbers, dates), `mc:AlternateContent`, WordArt, charts,
SmartArt, text inside pictures (listed to the founder as "text in images").

## Flow

1. Deck Doctor review (PDF or .pptx; a .pptx is kept at `vault/<uid>/deck-reviews/<id>/source.pptx`).
2. "Rewrite my deck" → `/deck/rewrite?review=<id>` → choose slides and options.
3. `deck-rewrite start`: charge one 'deck' unit (`sim_spend_credits(..., 'deck_rewrite')`),
   plan (cross-slide story, consistent numbers with Vault sources), rewrite 2 slides at a time,
   check, retry once, optional notes/order/new slides/design notes. Refund when nothing changed
   or on failure.
4. `check` (pptx): render compare, previews.
5. Founder decides line by line; `apply` writes `<title> - rewritten.pptx` to the Vault and
   returns a download link. PDF decks get the rewrite sheet (Word); Google Slides decks get
   their accepted edits written back with `batchUpdate`.

Options (all off by default): speaker notes (appended, never replacing the founder's), reorder
(suggested order, flexible slides travel with the slide before them), add missing slides
(copied from an existing slide's layout, text replaced, nothing else changed).

## Setup

- Edge Function secrets: `RENDER_SERVICE_URL`, `RENDER_SERVICE_SECRET` (already set for the
  Vault). Optional `DECK_REWRITE_CHAIN`.
- Render service: redeploy `services/render` to pick up `/deck-compare` and the new fonts.
  Without it the rewrite still works; the fit check is measured only, and the review screen says so.
- Google Slides direct: enable the Slides API in the Google project, add the
  `https://www.googleapis.com/auth/presentations` scope to the consent screen (Google verifies
  apps that use it), then set `VITE_GSLIDES=1` on Vercel. Until then the page tells founders to
  download their Google Slides deck as .pptx.

## Tests

- `_shared/pptx-model_test.ts`, `text-fit_test.ts`, `deck-rewrite-core_test.ts` (Deno)
- `supabase/tests/deck_rewrite_test.sql` (rows are server-only, billing unit)
- `services/render/test_deck_compare.py`
- `frontend/src/test/deck-rewrite.test.ts` (live fit, emphasis, rewrite sheet, Google Slides model and requests)
- Fixtures: `supabase/tests/deck-fixtures/*.pptx` from `scripts/deck/make-fixtures.py`

## Later

- Visual redesign (layouts, colours) as a separate, opt-in product.
- Keynote and Canva direct.
