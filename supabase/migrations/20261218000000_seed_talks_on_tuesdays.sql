-- Talks on Tuesdays: a national live-lecture series (Melbourne, Sydney,
-- Brisbane, Perth, Adelaide, Geelong). Each city has its own Eventbrite
-- collection, which lists that city's upcoming talks; the organiser page only
-- shows the first page across all cities.
--
-- Verified live 2026-12-18: the five eastern/perth collections carry ~37
-- upcoming events between them; Geelong currently has none but is included so
-- its next intake is picked up automatically.
--
-- Idempotent: url is UNIQUE, so re-running will not duplicate rows.

INSERT INTO public.event_sources (url, label) VALUES
  ('https://www.eventbrite.com.au/cc/melbourne-live-lecture-series-4787533', 'Talks on Tuesdays - Melbourne'),
  ('https://www.eventbrite.com.au/cc/sydney-live-lecture-series-4853903',    'Talks on Tuesdays - Sydney'),
  ('https://www.eventbrite.com.au/cc/brisbane-live-lecture-series-4853678',  'Talks on Tuesdays - Brisbane'),
  ('https://www.eventbrite.com.au/cc/perth-4859526',                          'Talks on Tuesdays - Perth'),
  ('https://www.eventbrite.com.au/cc/adelaide-live-lecture-series-4848341',  'Talks on Tuesdays - Adelaide'),
  ('https://www.eventbrite.com.au/cc/geelong-live-lecture-series-4838209',   'Talks on Tuesdays - Geelong')
ON CONFLICT (url) DO NOTHING;
