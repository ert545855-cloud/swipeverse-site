# Kurulum (sahip hesabı ve bağlantılar)

Varsayılan ya da sabit yönetici şifresi yoktur. Dışarıdan kayıt yoktur.

## 1. Supabase Auth ayarları (swipeup projesi, panelden)
1. Authentication → Sign In / Providers → **Allow new users to sign up: kapalı**.
   (Bu projenin Auth tablosunda kullanıcı yok; SwipeUp kendi kimlik sistemini kullandığı için etkilenmez.)
2. Authentication → URL Configuration → Site URL ve Redirect URLs: `https://vexora-k7m9.swipeverse.net`
3. Authentication → Multi-Factor: **TOTP açık**, **WebAuthn (passkey) açık**.
4. Project Settings → Data API → **Exposed schemas** listesine `vexora` ekle. (Eklenmezse giriş sonrası "Invalid schema: vexora" hatası çıkar. Şemadaki her tablo RLS ile korunur; anonim rol hiçbir tabloyu okuyamaz.)

## 2. İlk sahip hesabı
1. SQL Editor'da yalnız bir kez, kendi e-postanla:
   ```sql
   insert into vexora.bootstrap_owner(email) values ('SENIN-EPOSTAN');
   ```
2. Authentication → Users → **Invite user** ile aynı e-postayı davet et.
3. E-postadaki bağlantıyla panele gel: şifre belirle (doğrulayıcı uygulamada eski "SWIPEVERSE PRIVATE" kayıtları varsa sil; ekrandaki QR kodu yalnız "Yeni QR kod oluştur" ile değişir) (en az 14 karakter, büyük/küçük harf ve rakam), doğrulayıcı uygulamayı ekle, adını yaz → hesabın **sahip** olur. Bu adım üye listesi boşken yalnız bir kez çalışır.
4. Diğer kişileri panelden Sistem → Üyeler → Davet ile ekle; rol ve şirket yetkisi orada verilir.

## 3. Edge Function gizli anahtarları
Supabase → Edge Functions → Secrets (hiçbiri GitHub'a yazılmaz):
`SWIPEUP_BRIDGE_URL`, `SWIPEUP_BRIDGE_KEY`, `GITHUB_TOKEN`, `RENDER_API_KEY`, `HOSTINGER_API_TOKEN`,
`CONSILIA_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY`, `EXPO_TOKEN`, isteğe bağlı `ASSISTANT_MODEL`.

## 4. SwipeUp köprüsü
SwipeUp yönetim panelindeki mevcut ERP köprüsü tek anahtar destekler ve şu an ERP tarafından kullanılabilir. VEXORA için önerilen yol: SwipeUp'ta ikinci bir köprü kaydı (`settings/vexoraKopru`) ve yalnız gerekli izinlere sahip ayrı bir köprü moderatörü. Bu değişiklik SwipeUp deposunda ayrı bir PR olarak yapılmalı ve onayla canlıya alınmalı.

## 5. Yerel geliştirme
```
cd vexora && npm ci && npm run dev      # VEXORA_DEV_ORIGINS ile yerel köken izinlenir
npm run build && npm run lint:secrets
PGHOST=... supabase/tests/run.sh         # migration + RLS testleri
```
