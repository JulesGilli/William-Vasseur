-- The contact form's messages, and the room mock-ups for posters.

-- Every message sent from the site's contact form. Written only by the
-- contact function (service role); read, marked and deleted from the editor.
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('commission', 'order', 'collab', 'other')),
  name text not null,
  email text not null,
  message text not null,
  budget text,
  lang text,
  page text,
  -- A hash of the sender's address and the day: enough to slow a flood from
  -- one machine, useless for telling who anyone is the next day.
  ip_hash text,
  emailed boolean not null default false,
  read_at timestamptz
);

create index messages_recent on public.messages (created_at desc);
create index messages_by_sender on public.messages (ip_hash, created_at);

alter table public.messages enable row level security;

create policy "admins read messages" on public.messages
  for select to authenticated using (private.is_admin());
create policy "admins mark messages read" on public.messages
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "admins delete messages" on public.messages
  for delete to authenticated using (private.is_admin());

-- A poster's photo in a room. Either William uploads one per product, or the
-- build composes one from his room templates (site_content "mockup").
alter table public.products add column mockup text;

insert into public.site_content (key, value) values
  ('mockup', '{"portrait": {"room": "", "lights": ""}, "landscape": {"room": "", "lights": ""}}')
on conflict (key) do nothing;
