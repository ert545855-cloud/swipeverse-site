-- Oturum ve cihaz yönetimi, ilk sahip hesabının güvenli tanımlanması, şüpheli giriş izleme.

-- İlk sahip: yalnız veritabanı yöneticisinin (SQL) yazdığı e-posta, üye listesi boşken, iki aşamalı oturumla kendini sahip yapabilir.
create table vexora.bootstrap_owner (
  email text primary key,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
alter table vexora.bootstrap_owner enable row level security; -- politika yok: istemci okuyamaz/yazamaz
revoke all on vexora.bootstrap_owner from authenticated;

create or replace function vexora.claim_first_owner(p_display_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare em text := lower(auth.jwt() ->> 'email');
begin
  if not vexora.is_mfa() then raise exception 'Önce iki aşamalı doğrulamayı tamamla.'; end if;
  if exists (select 1 from vexora.members) then raise exception 'Sahip hesabı zaten tanımlı.'; end if;
  if not exists (select 1 from vexora.bootstrap_owner b where lower(b.email) = em and b.used_at is null) then
    raise exception 'Bu hesap ilk sahip olarak yetkilendirilmemiş.';
  end if;
  insert into vexora.members(user_id, display_name, role) values (auth.uid(), coalesce(nullif(trim(p_display_name), ''), em), 'owner');
  update vexora.bootstrap_owner set used_at = now() where lower(email) = em;
  return 'owner';
end $$;
revoke all on function vexora.claim_first_owner(text) from public, anon;
grant execute on function vexora.claim_first_owner(text) to authenticated;

-- Kendi oturumlarım (cihazlar)
create or replace function vexora.my_sessions()
returns table (id uuid, created_at timestamptz, updated_at timestamptz, user_agent text, ip text, aal text, current boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, s.updated_at, s.user_agent, host(s.ip), s.aal::text, s.id::text = (auth.jwt() ->> 'session_id')
  from auth.sessions s where s.user_id = auth.uid() and vexora.is_member()
  order by s.updated_at desc nulls last
$$;
revoke all on function vexora.my_sessions() from public, anon;
grant execute on function vexora.my_sessions() to authenticated;

-- Bir oturumu (kendi) ya da bir üyenin tüm oturumlarını (yalnız sahip) sonlandır
create or replace function vexora.end_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not vexora.is_member() then raise exception 'yetki yok'; end if;
  delete from auth.sessions where id = p_session and (user_id = auth.uid() or vexora.is_owner());
  perform vexora.write_audit('oturum_sonlandırıldı', 'oturum', p_session::text, null, '{}'::jsonb);
end $$;
create or replace function vexora.end_all_sessions(p_user uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not (vexora.is_owner() or (p_user = auth.uid() and vexora.is_member())) then raise exception 'Yalnız sahip başka üyenin oturumlarını kapatabilir.'; end if;
  delete from auth.sessions where user_id = p_user and id::text <> coalesce(auth.jwt() ->> 'session_id', '');
  get diagnostics n = row_count;
  perform vexora.write_audit('tüm_oturumlar_sonlandırıldı', 'üye', p_user::text, null, jsonb_build_object('adet', n));
  return n;
end $$;
revoke all on function vexora.end_session(uuid), vexora.end_all_sessions(uuid) from public, anon;
grant execute on function vexora.end_session(uuid), vexora.end_all_sessions(uuid) to authenticated;

-- Şüpheli giriş izleme: Supabase Auth denetim kaydından son başarısız/başarılı girişler (yalnız sahip/yönetici)
create or replace function vexora.auth_events(p_limit int default 100)
returns table (at timestamptz, action text, actor text, ip text)
language sql stable security definer set search_path = '' as $$
  select e.created_at, e.payload ->> 'action', coalesce(e.payload ->> 'actor_username', e.payload ->> 'actor_id'), e.ip_address
  from auth.audit_log_entries e
  where vexora.is_admin() and (e.payload ->> 'action') in ('login','logout','user_signedup','user_invited','user_recovery_requested','token_revoked','user_repeated_signup','user_updated_password','factor_in_progress','factor_unenrolled','mfa_code_login','verification_attempted')
  order by e.created_at desc limit least(greatest(p_limit, 1), 500)
$$;
revoke all on function vexora.auth_events(int) from public, anon;
grant execute on function vexora.auth_events(int) to authenticated;
