-- 105 articles stored tags as one comma-separated JSON string ("ai,product,africa")
-- instead of a JSON array; pages that list tags crashed on them (advisor
-- Insights: tags.slice(...).map is not a function). Split them into arrays.
UPDATE public.articles
SET tags = coalesce((
  SELECT jsonb_agg(trim(t)) FROM unnest(string_to_array(tags #>> '{}', ',')) AS t WHERE trim(t) <> ''
), '[]'::jsonb)
WHERE jsonb_typeof(tags) = 'string';

-- Keep it that way: any future string is split on write.
CREATE OR REPLACE FUNCTION public.articles_tags_array()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tags IS NOT NULL AND jsonb_typeof(NEW.tags) = 'string' THEN
    NEW.tags := coalesce((
      SELECT jsonb_agg(trim(t)) FROM unnest(string_to_array(NEW.tags #>> '{}', ',')) AS t WHERE trim(t) <> ''
    ), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS articles_tags_array ON public.articles;
CREATE TRIGGER articles_tags_array BEFORE INSERT OR UPDATE OF tags ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.articles_tags_array();
