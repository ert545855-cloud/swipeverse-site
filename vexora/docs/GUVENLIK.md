# Güvenlik önlemleri ve test sonuçları

## Önlemler
- Kayıt kapalı; hesaplar yalnız sahibin davetiyle.
- İki aşamalı doğrulama zorunlu: RLS her tabloda `aal2` ister; tek faktörlü oturum hiçbir veri okuyamaz.
- Passkey: WebAuthn MFA faktörü olarak eklenebilir.
- Roller: owner, admin, manager, staff, viewer; şirket bazında `company_members` yetkisi.
- Başarısız giriş: Supabase Auth hız sınırı + istemcide artan bekleme süresi.
- Şüpheli giriş kaydı: Supabase Auth denetim günlüğü yalnız yöneticiye gösterilir.
- Oturum/cihaz yönetimi: kendi oturumlarını görme, tek oturum ya da tüm oturumları kapatma; sahip başka üyenin oturumlarını kapatabilir.
- Hassas veriler: maaş/ücret ayrı tabloda, yalnız yönetici; dokümanlar özel bucket, 60 sn imzalı bağlantı.
- Gizli anahtarlar yalnız Edge Function ortamında; CI her derlemede depoyu tarar.
- Denetim kaydı: tüm tablo değişiklikleri ve kritik işlemler `audit_log`'da; silme yok, arşiv var.
- Web: katı CSP, X-Frame-Options DENY, HSTS, nosniff, no-referrer, X-Robots-Tag noindex, robots.txt Disallow.
- Alt alan adı gizliliği güvenlik sayılmaz; tüm koruma kimlik doğrulama ve RLS'tedir.
- SQL injection: PostgREST parametreli sorgular, `security definer` fonksiyonlarda `search_path = ''`.
- XSS: React kaçışı, `dangerouslySetInnerHTML` yok, CSP'de satır içi betik yok.
- CSRF: oturum çerezle değil Authorization başlığıyla taşınır; Edge Function CORS yalnız panel kökenine açık.

## Test sonuçları (19.12.2026)
| Test | Sonuç |
|---|---|
| Yerel Postgres 16'da migration + RLS (T1–T9: MFA'sız okuma engeli, şirket ayrımı, rol yetkileri, silme engeli, ücret gizliliği, onay akışı, sahip tanımlama, oturum fonksiyonları) | Geçti |
| GitHub Actions (gizli anahtar taraması, RLS testleri, tip denetimi, derleme) | Geçti |
| Canlı ve yerel şema parmak izi karşılaştırması | Aynı |
| Supabase güvenlik danışmanı (vexora şeması) | Bulgu yok |
| SwipeUp uygulama rolleri `vexora` şemasını okuyabiliyor mu | Hayır (superuser/bypassrls değil) |
| Edge Function'a kimliksiz istek | 401 reddedildi |
| `/.git/config` | 403 |
| Hostinger yer tutucusu `/default.php` | 403 |
| `swipeverse.net/vexora-app/` (ana alan adı üzerinden klasör) | 404 |
| HTTPS ve SSL | Etkin |
| Ana site swipeverse.net | Değişmedi, açılıyor (son dağıtım 28.11.2026) |

## Canlı, sahip hesabıyla doğrulama (20.12.2026)
| Test | Sonuç |
|---|---|
| Sahip hesabı: davet → şifre → TOTP → sahip tanımlama | Tamamlandı (ilk sahip kaydı bir kez kullanıldı) |
| Sahip, iki aşamalı oturumla (aal2) | 5 şirket, 8 PANAMA adımı, denetim kaydı ve bağlantılar görünür, rol "owner" |
| Aynı hesap tek faktörlü oturumla (aal1) | Hiçbir veri görünmez |
| Üye olmayan bir hesap (aal2) | Hiçbir veri görünmez |
| Gizli anahtarı girilmemiş servis çağrıları | "Erişim bekliyor: … tanımlı değil" mesajı, sahte veri yok |
| TOTP kurulumu | QR yeniden açılışta korunuyor (birim testleri geçti) |
