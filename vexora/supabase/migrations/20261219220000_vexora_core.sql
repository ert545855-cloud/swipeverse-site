-- VEXORA çekirdek: ayrı şema, üyelik, şirketler, denetim kaydı, onaylar, bildirimler, tercihler.
-- Bu şema swipeup projesinde durur ama SwipeUp/ERP tablolarına dokunmaz; yalnız vexora.* nesneleri oluşturur.
create schema if not exists vexora;
revoke all on schema vexora from public, anon;
grant usage on schema vexora to authenticated, service_role;

-- ---------- Yardımcı: zaman damgası ----------
create or replace function vexora.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ---------- Üyeler (yalnız önceden yetkilendirilmiş hesaplar) ----------
create table vexora.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'viewer' check (role in ('owner','admin','manager','staff','viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger members_touch before update on vexora.members for each row execute function vexora.touch();

create table vexora.companies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(name) between 1 and 80),
  kind text not null default 'brand' check (kind in ('holding','brand')),
  sector text,
  logo_path text,
  colors jsonb not null default '{}'::jsonb,
  domain text,
  github_repo text,
  server_ref text,
  database_ref text,
  modules text[] not null default '{}',
  status text not null default 'active' check (status in ('setup','active','archived')),
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create trigger companies_touch before update on vexora.companies for each row execute function vexora.touch();

create table vexora.company_members (
  company_id uuid not null references vexora.companies(id) on delete restrict,
  user_id uuid not null references vexora.members(user_id) on delete cascade,
  role text not null default 'viewer' check (role in ('manager','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

-- ---------- Yetki yardımcıları (RLS) ----------
-- Her istek iki aşamalı doğrulamadan geçmiş (aal2) ve etkin üye olmalı.
create or replace function vexora.is_mfa() returns boolean language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
$$;
create or replace function vexora.my_role() returns text language sql stable security definer set search_path = '' as $$
  select m.role from vexora.members m where m.user_id = auth.uid() and m.active
$$;
create or replace function vexora.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select vexora.is_mfa() and exists (select 1 from vexora.members m where m.user_id = auth.uid() and m.active)
$$;
create or replace function vexora.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select vexora.is_mfa() and coalesce(vexora.my_role() in ('owner','admin'), false)
$$;
create or replace function vexora.is_owner() returns boolean language sql stable security definer set search_path = '' as $$
  select vexora.is_mfa() and coalesce(vexora.my_role() = 'owner', false)
$$;
create or replace function vexora.can_read(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select vexora.is_mfa() and (
    vexora.is_admin()
    or (vexora.my_role() is not null and exists (select 1 from vexora.company_members c where c.company_id = cid and c.user_id = auth.uid()))
  )
$$;
create or replace function vexora.can_write(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select vexora.is_mfa() and (
    vexora.is_admin()
    or (coalesce(vexora.my_role() in ('manager','staff'), false) and exists (
      select 1 from vexora.company_members c where c.company_id = cid and c.user_id = auth.uid() and c.role in ('manager','editor')))
  )
$$;
revoke all on function vexora.my_role(), vexora.is_member(), vexora.is_admin(), vexora.is_owner(), vexora.can_read(uuid), vexora.can_write(uuid) from public, anon;
grant execute on function vexora.is_mfa(), vexora.my_role(), vexora.is_member(), vexora.is_admin(), vexora.is_owner(), vexora.can_read(uuid), vexora.can_write(uuid) to authenticated;

-- ---------- Denetim kaydı (yalnız eklenir, değiştirilemez, silinemez) ----------
create table vexora.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_email text,
  action text not null,
  entity text,
  entity_id text,
  company_id uuid,
  detail jsonb not null default '{}'::jsonb
);
create index audit_log_at on vexora.audit_log (at desc);
create index audit_log_company on vexora.audit_log (company_id, at desc);

create or replace function vexora.write_audit(p_action text, p_entity text, p_entity_id text, p_company uuid, p_detail jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into vexora.audit_log(actor, actor_email, action, entity, entity_id, company_id, detail)
  values (auth.uid(), auth.jwt() ->> 'email', p_action, p_entity, p_entity_id, p_company, coalesce(p_detail, '{}'::jsonb));
end $$;
revoke all on function vexora.write_audit(text,text,text,uuid,jsonb) from public, anon, authenticated;

-- İstemci yalnız kendi oturum olaylarını (giriş, çıkış, oturum sonlandırma) yazabilir.
create or replace function vexora.log_event(p_action text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if p_action not in ('giriş','çıkış','mfa_kuruldu','mfa_doğrulandı','mfa_başarısız','passkey_eklendi','oturumlar_kapatıldı','dışa_aktarım') then
    raise exception 'izin verilmeyen olay';
  end if;
  perform vexora.write_audit(p_action, 'oturum', auth.uid()::text, null, p_detail);
end $$;
revoke all on function vexora.log_event(text, jsonb) from public, anon;
grant execute on function vexora.log_event(text, jsonb) to authenticated;

-- Tüm iş tablolarında ekleme/güncelleme/silme kendiliğinden kayda düşer.
create or replace function vexora.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb; cid uuid; rid text;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  cid := nullif(rec ->> 'company_id', '')::uuid;
  if tg_table_name = 'companies' then cid := (rec ->> 'id')::uuid; end if;
  rid := coalesce(rec ->> 'id', rec ->> 'user_id', '');
  perform vexora.write_audit(lower(tg_op), tg_table_name, rid, cid,
    case when tg_op = 'UPDATE' then jsonb_build_object('önce', to_jsonb(old), 'sonra', to_jsonb(new)) else rec end);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function vexora.no_delete() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Kayıt silinemez; arşivleyin.'; end $$;
create trigger audit_no_update before update or delete on vexora.audit_log for each row execute function vexora.no_delete();
create trigger companies_no_delete before delete on vexora.companies for each row execute function vexora.no_delete();
create trigger companies_audit after insert or update on vexora.companies for each row execute function vexora.audit_row();
create trigger members_audit after insert or update or delete on vexora.members for each row execute function vexora.audit_row();
create trigger company_members_audit after insert or update or delete on vexora.company_members for each row execute function vexora.audit_row();

-- ---------- Entegrasyonlar (gizli anahtar YOK; anahtarlar Edge Function Secrets'ta) ----------
create table vexora.integrations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references vexora.companies(id),
  provider text not null,
  label text not null,
  status text not null default 'pending_access' check (status in ('ok','degraded','error','pending_access','disabled')),
  last_checked_at timestamptz,
  last_ok_at timestamptz,
  last_error text,
  config jsonb not null default '{}'::jsonb,
  unique (company_id, provider, label)
);

-- Gerçek kaynaklardan gelen ölçümler (yalnız Edge Function yazar). Sahte veri yok.
create table vexora.metrics (
  id bigint generated always as identity primary key,
  company_id uuid not null references vexora.companies(id),
  source text not null,
  metric text not null,
  value numeric,
  value_text text,
  captured_at timestamptz not null default now(),
  meta jsonb not null default '{}'::jsonb
);
create index metrics_lookup on vexora.metrics (company_id, source, metric, captured_at desc);
create view vexora.metrics_latest with (security_invoker = true) as
  select distinct on (company_id, source, metric) * from vexora.metrics order by company_id, source, metric, captured_at desc;

-- ---------- Onaylar (kritik işlemler: dağıtım, yeniden başlatma, geri alma, harcama, silme) ----------
create table vexora.approvals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references vexora.companies(id),
  kind text not null,
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected','executed','failed','expired')),
  requested_by uuid not null default auth.uid(),
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  result jsonb
);
create trigger approvals_audit after insert or update on vexora.approvals for each row execute function vexora.audit_row();
create trigger approvals_no_delete before delete on vexora.approvals for each row execute function vexora.no_delete();

-- ---------- Bildirimler ve tercihler ----------
create table vexora.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references vexora.companies(id),
  user_id uuid,
  category text not null,
  severity text not null default 'info' check (severity in ('info','success','warning','critical')),
  title text not null,
  body text,
  link text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_recent on vexora.notifications (created_at desc);

create table vexora.user_prefs (
  user_id uuid primary key default auth.uid() references vexora.members(user_id) on delete cascade,
  theme text not null default 'system' check (theme in ('system','dark','light')),
  tile_order text[] not null default '{}',
  hidden_tiles text[] not null default '{}',
  notification_filters jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger user_prefs_touch before update on vexora.user_prefs for each row execute function vexora.touch();

-- ---------- RLS ----------
alter table vexora.members enable row level security;
alter table vexora.companies enable row level security;
alter table vexora.company_members enable row level security;
alter table vexora.audit_log enable row level security;
alter table vexora.integrations enable row level security;
alter table vexora.metrics enable row level security;
alter table vexora.approvals enable row level security;
alter table vexora.notifications enable row level security;
alter table vexora.user_prefs enable row level security;

create policy members_self_read on vexora.members for select to authenticated using (user_id = auth.uid() or vexora.is_admin());
create policy members_owner_write on vexora.members for all to authenticated using (vexora.is_owner()) with check (vexora.is_owner());

create policy companies_read on vexora.companies for select to authenticated using (vexora.can_read(id));
create policy companies_insert on vexora.companies for insert to authenticated with check (vexora.is_admin());
create policy companies_update on vexora.companies for update to authenticated using (vexora.is_admin()) with check (vexora.is_admin());

create policy cm_read on vexora.company_members for select to authenticated using (user_id = auth.uid() or vexora.is_admin());
create policy cm_write on vexora.company_members for all to authenticated using (vexora.is_owner()) with check (vexora.is_owner());

create policy audit_read on vexora.audit_log for select to authenticated using (vexora.is_admin() or (company_id is not null and vexora.can_read(company_id) and vexora.my_role() = 'manager'));

create policy integrations_read on vexora.integrations for select to authenticated using (company_id is null and vexora.is_member() or vexora.can_read(company_id));
create policy integrations_admin on vexora.integrations for all to authenticated using (vexora.is_admin()) with check (vexora.is_admin());

create policy metrics_read on vexora.metrics for select to authenticated using (vexora.can_read(company_id));

create policy approvals_read on vexora.approvals for select to authenticated using (company_id is null and vexora.is_admin() or vexora.can_read(company_id));
create policy approvals_request on vexora.approvals for insert to authenticated
  with check (status = 'pending' and requested_by = auth.uid() and decided_by is null and (company_id is null and vexora.is_admin() or vexora.can_write(company_id)));
-- Karar: yalnız sahip (owner) ve iki aşamalı oturumla; sonuç alanını yalnız Edge Function yazar.
create policy approvals_decide on vexora.approvals for update to authenticated
  using (vexora.is_owner() and status = 'pending')
  with check (vexora.is_owner() and status in ('approved','rejected') and decided_by = auth.uid());

create policy notifications_read on vexora.notifications for select to authenticated
  using ((user_id is null or user_id = auth.uid()) and (company_id is null and vexora.is_member() or vexora.can_read(company_id)));
create policy notifications_mark on vexora.notifications for update to authenticated
  using ((user_id is null or user_id = auth.uid()) and vexora.is_member()) with check (vexora.is_member());

create policy prefs_self on vexora.user_prefs for all to authenticated using (user_id = auth.uid() and vexora.is_member()) with check (user_id = auth.uid() and vexora.is_member());

grant select, insert, update on all tables in schema vexora to authenticated;
revoke insert, update on vexora.audit_log, vexora.metrics from authenticated;
grant select on vexora.metrics_latest to authenticated;
grant all on all tables in schema vexora to service_role;
grant usage, select on all sequences in schema vexora to service_role;

-- Bildirim güncellemesinde yalnız okundu alanı değişebilir.
create or replace function vexora.notifications_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.id, new.company_id, new.user_id, new.category, new.severity, new.title, new.body, new.link, new.created_at)
     is distinct from (old.id, old.company_id, old.user_id, old.category, old.severity, old.title, old.body, old.link, old.created_at)
     and current_user = 'authenticated' then
    raise exception 'Bildirimde yalnız okundu bilgisi değişebilir.';
  end if;
  return new;
end $$;
create trigger notifications_guard before update on vexora.notifications for each row execute function vexora.notifications_guard();
