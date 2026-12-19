-- Gerçek şirket ve markalar (istatistik değil, kimlik kaydı). Sahte satış/müşteri/kullanıcı verisi eklenmez.
insert into vexora.companies (slug, name, kind, sector, colors, domain, github_repo, server_ref, database_ref, modules, status, sort) values
 ('swipeverse', 'SWIPEVERSE', 'holding', 'Holding', '{"primary":"#0B0B12","accent":"#7C5CFF"}', 'swipeverse.net', 'ert545855-cloud/swipeverse-site', 'hostinger:swipeverse.net', null,
   '{finans,ik,pazarlama,proje,teknoloji,dokuman,rapor}', 'active', 0),
 ('swipeup', 'SwipeUp', 'brand', 'Sosyal uygulama', '{"primary":"#7C3AED","accent":"#EC4899"}', null, 'ert545855-cloud/JAHDFJLGBPOCGDRJG45222', 'render:srv-dbu8ijbrjlhs739ud2k0', 'supabase:hzdgexespetqktkekhco#swipeup',
   '{swipeup,finans,ik,pazarlama,proje,teknoloji,dokuman}', 'active', 10),
 ('clubempire', 'Club Empire', 'brand', 'Futbol oyunu', '{"primary":"#0F5132","accent":"#F5C542"}', null, 'ert545855-cloud/clubempire', null, null,
   '{oyun,finans,pazarlama,proje,teknoloji,dokuman}', 'active', 20),
 ('panama', 'PANAMA', 'brand', 'Giyim ve moda', '{"primary":"#0E0D0B","accent":"#C9A55A","cream":"#F3EBDD","stone":"#A39E93"}', null, 'ert545855-cloud/PANAMA', null, null,
   '{panama,finans,ik,pazarlama,proje,dokuman}', 'setup', 30),
 ('consilia', 'Consilia', 'brand', 'Yapay zekâ', '{"primary":"#0E1726","accent":"#38BDF8"}', 'consilia.onrender.com', 'ert545855-cloud/yapayzz', 'render:srv-dcgr8hdbedkc73c9h4j0', 'supabase:sdauprnbqfdikkrbcdcj',
   '{consilia,finans,pazarlama,proje,teknoloji,dokuman}', 'active', 40)
on conflict (slug) do nothing;

-- PANAMA kuruluş başlıkları (kullanıcının verdiği kuruluş listesi; durum: yapılacak)
insert into vexora.pan_setup_steps (company_id, area, title, sort)
select c.id, s.area, s.title, s.sort from vexora.companies c,
 (values ('Şirket', 'Şirket kuruluş işlemleri', 10), ('Resmi', 'Vergi ve resmi belgeler', 20), ('Marka', 'Marka tescili (PANAMA)', 30),
         ('Bütçe', 'Kuruluş bütçesi', 40), ('Plan', 'İş planı', 50), ('Tedarik', 'Tedarikçi araştırmaları', 60),
         ('Üretim', 'Üretici ve atölye seçimi', 70), ('Hukuk', 'Sözleşmeler', 80)) as s(area, title, sort)
where c.slug = 'panama' and not exists (select 1 from vexora.pan_setup_steps p where p.company_id = c.id);

-- Entegrasyon kayıtları: anahtar girilene kadar "erişim bekliyor"
insert into vexora.integrations (company_id, provider, label, config)
select c.id, i.provider, i.label, i.config::jsonb from vexora.companies c
join (values
  ('swipeverse','hostinger','Hostinger: swipeverse.net','{"domain":"swipeverse.net"}'),
  ('swipeverse','github','GitHub: ert545855-cloud','{"owner":"ert545855-cloud"}'),
  ('swipeverse','render','Render','{"workspace":"tea-dbtvapjm8hqs73dlkhl0"}'),
  ('swipeverse','supabase','Supabase','{}'),
  ('swipeverse','expo','Expo / EAS','{}'),
  ('swipeup','swipeup_bridge','SwipeUp yönetim köprüsü','{"base":"https://swipeup-5py5.onrender.com"}'),
  ('swipeup','render','Render: swipeup','{"service":"srv-dbu8ijbrjlhs739ud2k0"}'),
  ('swipeup','github','GitHub: SwipeUp','{"repo":"ert545855-cloud/JAHDFJLGBPOCGDRJG45222"}'),
  ('swipeup','app_store','App Store Connect','{}'),
  ('swipeup','google_play','Google Play Console','{}'),
  ('clubempire','github','GitHub: clubempire','{"repo":"ert545855-cloud/clubempire"}'),
  ('clubempire','clubempire_api','Club Empire çevrim içi API','{"note":"online/api henüz yayında değil"}'),
  ('consilia','consilia','Consilia Supabase','{"project":"sdauprnbqfdikkrbcdcj"}'),
  ('consilia','render','Render: consilia','{"service":"srv-dcgr8hdbedkc73c9h4j0"}'),
  ('consilia','github','GitHub: yapayzz','{"repo":"ert545855-cloud/yapayzz"}'),
  ('panama','github','GitHub: PANAMA','{"repo":"ert545855-cloud/PANAMA"}')
) as i(slug, provider, label, config) on i.slug = c.slug
on conflict do nothing;
