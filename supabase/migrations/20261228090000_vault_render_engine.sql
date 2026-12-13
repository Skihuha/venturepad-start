-- Which renderer drew a document's page images. pdf.js 4.x painted Chrome's
-- function-based gradients hot pink; files without a current engine are
-- redrawn in the background when their owner opens Founder Vault.
ALTER TABLE public.vault_files ADD COLUMN IF NOT EXISTS render_engine text;
COMMENT ON COLUMN public.vault_files.render_engine IS
  'Renderer of the page images, e.g. pdfjs-5.7.284 (browser) or poppler (render service). NULL = drawn before this was recorded.';
