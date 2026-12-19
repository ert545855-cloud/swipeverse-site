-- RLS ve güvenlik testleri. Her blok beklenen sonucu doğrular; biri tutmazsa hata verir.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','owner@test'), ('00000000-0000-0000-0000-00000000000b','staff@test'), ('00000000-0000-0000-0000-00000000000c','yabanci@test');
insert into vexora.members(user_id, display_name, role) values ('00000000-0000-0000-0000-00000000000a','Sahip','owner'), ('00000000-0000-0000-0000-00000000000b','Personel','staff');
insert into vexora.company_members(company_id, user_id, role) select id, '00000000-0000-0000-0000-00000000000b', 'editor' from vexora.companies where slug='panama';

create or replace function pg_temp.as_user(uid text, aal text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'aal', aal, 'email', 'x@test', 'role', 'authenticated')::text, false); end $$;

-- 1) Üye olmayan, MFA'lı olsa bile hiçbir şey görmez
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c','aal2'); set role authenticated;
do $$ begin if (select count(*) from vexora.companies) <> 0 then raise exception 'T1: yabancı şirketleri gördü'; end if; end $$;
reset role;

-- 2) Sahip, MFA olmadan (aal1) hiçbir şey görmez
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a','aal1'); set role authenticated;
do $$ begin if (select count(*) from vexora.companies) <> 0 then raise exception 'T2: aal1 ile veri göründü'; end if; end $$;
reset role;

-- 3) Sahip aal2 ile hepsini görür, şirket ekler, silemez
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a','aal2'); set role authenticated;
do $$ begin if (select count(*) from vexora.companies) <> 5 then raise exception 'T3: sahip 5 şirketi görmedi'; end if; end $$;
insert into vexora.companies(slug, name) values ('deneme-sirket', 'Deneme');
do $$ begin
  begin delete from vexora.companies where slug = 'deneme-sirket'; raise exception 'T3: silme engellenmedi';
  exception when others then if sqlerrm like 'T3%' then raise; end if; end;
end $$;
update vexora.companies set status = 'archived', archived_at = now() where slug = 'deneme-sirket';
reset role;

-- 4) Personel yalnız yetkili olduğu PANAMA'yı görür, SwipeUp'a yazamaz
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b','aal2'); set role authenticated;
do $$ begin if (select count(*) from vexora.companies) <> 1 then raise exception 'T4: personel % şirket gördü', (select count(*) from vexora.companies); end if; end $$;
insert into vexora.pan_suppliers(company_id, name, kind) select id, 'Atölye A', 'atolye' from vexora.companies where slug = 'panama';
do $$ declare sid uuid; begin
  select id into sid from vexora.companies where slug = 'swipeup';
  begin insert into vexora.tasks(company_id, title) values ((select id from vexora.companies limit 0), 'x'); exception when others then null; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b','aal2');
do $$ declare sid uuid; ok boolean := false; begin
  select id into sid from vexora.companies where slug = 'swipeup';
  perform set_config('vx.sid', sid::text, false);
end $$;
set role authenticated;
do $$ begin
  begin insert into vexora.tasks(company_id, title) values (current_setting('vx.sid')::uuid, 'izinsiz'); raise exception 'T4: yetkisiz yazma geçti';
  exception when insufficient_privilege then null; when others then if sqlerrm like 'T4%' then raise; end if; end;
end $$;
-- maaş tablosunu göremez
do $$ begin if (select count(*) from vexora.hr_compensation) <> 0 then raise exception 'T4: maaş göründü'; end if; end $$;
-- denetim kaydını göremez (manager değil)
do $$ begin if (select count(*) from vexora.audit_log) <> 0 then raise exception 'T4: denetim kaydı göründü'; end if; end $$;
-- kendini sahip yapamaz
update vexora.members set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000000b';
reset role;
do $$ begin if (select role from vexora.members where user_id = '00000000-0000-0000-0000-00000000000b') <> 'staff' then raise exception 'T4: yetki yükseltme geçti'; end if; end $$;

-- 5) Denetim kaydı değiştirilemez ve işlemler kayda düşer
do $$ begin if (select count(*) from vexora.audit_log where entity = 'pan_suppliers') < 1 then raise exception 'T5: tedarikçi eklemesi kayda düşmedi'; end if; end $$;
do $$ begin
  begin update vexora.audit_log set action = 'x'; raise exception 'T5: kayıt değişti';
  exception when others then if sqlerrm like 'T5%' then raise; end if; end;
end $$;

-- 6) Onay: personel onay isteyemez (SwipeUp'a yazamaz), sahip karar verir ama içeriği değiştiremez
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a','aal2'); set role authenticated;
insert into vexora.approvals(company_id, kind, title, payload) values (current_setting('vx.sid')::uuid, 'render_restart', 'Yeniden başlat', '{"service":"x"}');
do $$ begin
  begin update vexora.approvals set payload = '{"service":"y"}', status = 'approved', decided_by = auth.uid(); raise exception 'T6: içerik değişti';
  exception when others then if sqlerrm like 'T6%' then raise; end if; end;
end $$;
update vexora.approvals set status = 'approved', decided_by = auth.uid();
do $$ begin if (select status from vexora.approvals limit 1) <> 'approved' then raise exception 'T6: onay kaydedilmedi'; end if; end $$;
reset role;

-- 7) anon hiçbir şeye erişemez
set role anon;
do $$ begin
  begin perform 1 from vexora.companies; raise exception 'T7: anon erişti';
  exception when insufficient_privilege then null; when others then if sqlerrm like 'T7%' then raise; end if; end;
end $$;
reset role;
select 'TÜM RLS TESTLERİ GEÇTİ' as sonuc;

-- 8) İlk sahip yalnız izinli e-postayla ve üye listesi boşken tanımlanır
reset role;
create temp table _m as select * from vexora.members;
alter table vexora.company_members disable trigger company_members_audit; alter table vexora.members disable trigger members_audit;
delete from vexora.user_prefs; delete from vexora.company_members; delete from vexora.members;
insert into vexora.bootstrap_owner(email) values ('owner@test');
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-00000000000c','aal','aal2','email','yabanci@test')::text, false);
set role authenticated;
do $$ begin begin perform vexora.claim_first_owner('x'); raise exception 'T8: izinsiz e-posta sahip oldu'; exception when others then if sqlerrm like 'T8%' then raise; end if; end; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-00000000000a','aal','aal1','email','owner@test')::text, false);
set role authenticated;
do $$ begin begin perform vexora.claim_first_owner('x'); raise exception 'T8: aal1 ile sahip oldu'; exception when others then if sqlerrm like 'T8%' then raise; end if; end; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-00000000000a','aal','aal2','email','OWNER@test')::text, false);
set role authenticated;
select vexora.claim_first_owner('Sahip');
do $$ begin begin perform vexora.claim_first_owner('x'); raise exception 'T8: ikinci kez sahip oldu'; exception when others then if sqlerrm like 'T8%' then raise; end if; end; end $$;
reset role;
-- bootstrap tablosu istemciden okunamaz
set role authenticated;
do $$ begin begin perform 1 from vexora.bootstrap_owner; raise exception 'T8: bootstrap okundu'; exception when insufficient_privilege then null; when others then if sqlerrm like 'T8%' then raise; end if; end; end $$;
reset role;

-- 9) Oturum sonlandırma: başkasının oturumunu yalnız sahip kapatır
insert into auth.sessions(id, user_id) values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-00000000000b');
insert into vexora.members(user_id, display_name, role) values ('00000000-0000-0000-0000-00000000000b','Personel','staff');
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-00000000000b','aal','aal2','email','staff@test','session_id','x')::text, false);
set role authenticated;
do $$ begin if (select count(*) from vexora.my_sessions()) <> 1 then raise exception 'T9: kendi oturumunu görmedi'; end if; end $$;
do $$ begin begin perform vexora.end_all_sessions('00000000-0000-0000-0000-00000000000a'); raise exception 'T9: personel sahibin oturumunu kapattı'; exception when others then if sqlerrm like 'T9%' then raise; end if; end; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-00000000000a','aal','aal2','email','owner@test','session_id','y')::text, false);
set role authenticated;
select vexora.end_all_sessions('00000000-0000-0000-0000-00000000000b');
reset role;
do $$ begin if exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-00000000000b') then raise exception 'T9: oturum kapanmadı'; end if; end $$;
select 'OTURUM VE SAHİP TESTLERİ GEÇTİ' as sonuc;
