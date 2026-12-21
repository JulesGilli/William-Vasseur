-- Videos on a project, played from its pop-up.
--
-- [{ "src": "videos/…", "poster": "videos/…" | null, "label": "Turntable",
--    "_i18n": { "fr": { "label": "…" } } }]
--
-- A stage of the process may carry a "video" of its own too; stages are
-- already jsonb, so that needs nothing here.
alter table public.projects
  add column videos jsonb not null default '[]'
  check (jsonb_typeof(videos) = 'array');

-- What cameras and render engines export. The build turns all of it into MP4.
update storage.buckets
set allowed_mime_types = array[
  'image/webp', 'image/png', 'image/jpeg', 'model/gltf-binary', 'application/octet-stream',
  'video/mp4', 'video/quicktime', 'video/webm'
]
where id = 'media';
