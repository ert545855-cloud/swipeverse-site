-- Logo deposu (logolar herkese açık marka varlığıdır; yalnız yöneticiler yükleyebilir) ve bildirimlerde tekrar önleme.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vexora-logos', 'vexora-logos', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;
create policy "vexora logos write" on storage.objects for insert to authenticated
  with check (bucket_id = 'vexora-logos' and vexora.is_admin());

alter table vexora.notifications add column if not exists dedupe_key text;
create unique index if not exists notifications_dedupe on vexora.notifications (dedupe_key) where dedupe_key is not null;
