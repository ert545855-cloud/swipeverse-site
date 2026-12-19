# Mimari

```
Tarayıcı (React 19 + Vite + TS, PWA)
   │  yalnız yayımlanabilir anahtar (publishable) + kullanıcı oturumu
   ▼
Supabase "swipeup" projesi (eu-central-1)
   ├─ Auth: e-posta/şifre + zorunlu TOTP + passkey (WebAuthn MFA), kayıt kapalı, davetle hesap
   ├─ Postgres "vexora" şeması (SwipeUp'ın kendi tablolarından ayrı)
   │    RLS: her tablo aal2 (iki aşamalı oturum) + üyelik + şirket yetkisi ister
   │    audit_log tetikleyicileri, silme yerine arşiv (no_delete tetikleyicileri)
   ├─ Storage: vexora-docs (özel, şirket klasörü bazlı politika), vexora-logos (herkese açık logo)
   └─ Edge Functions (gizli anahtarlar yalnız burada)
        ├─ vexora-hub: SwipeUp köprüsü, GitHub, Render, Hostinger, Consilia, davet, onaylı işlemler
        └─ vexora-assistant: Consilia model havuzu üzerinden yapay zekâ asistanı (OpenRouter)

Hostinger: public_html/vexora-app  ←  git (vexora-dist dalı)
GitHub Actions (vexora dalı): gizli anahtar taraması → migration + RLS testleri → derleme → vexora-dist
```

## Marka veri erişim katmanı
- **SwipeUp**: kendi sunucusundaki ERP köprüsü (`/api/kopru/*`, `X-Kopru-Anahtari`). Panel köprüyü yalnız Edge Function üzerinden çağırır; anahtar tarayıcıya gelmez. Üretim veritabanları birleştirilmez.
- **Club Empire**: çevrimiçi sunucu API'si henüz yayında değil; sistem tablosu hangi değişikliğin sunucudan, hangisinin APK güncellemesiyle yapılabileceğini gösterir.
- **PANAMA**: kurulum modunda, kendi tabloları `vexora.pan_*`. Sahte satış/müşteri verisi yok.
- **Consilia**: ayrı Supabase projesi; okuma/yazma yalnız Edge Function içindeki servis anahtarıyla.
- **Holding merkezleri** (finans, İK, pazarlama, proje, doküman): `vexora` şemasında, şirket bazında ayrılmış.

## Kritik işlemler
Render yeniden başlatma/deploy/geri alma, SwipeUp duyuru, içerik silme, bakım modu: önce `approvals` tablosuna istek düşer, yalnız **sahip** onaylar, onaydan sonra 30 dakika içinde Edge Function yürütür, her adım denetim kaydına yazılır.

## Bağlı servisler
| Servis | Durum | Gereken |
|---|---|---|
| Supabase (veri, kimlik, dosya, fonksiyon) | Çalışıyor | — |
| Hostinger (yayın) | Çalışıyor | Alan adı listesi için `HOSTINGER_API_TOKEN` |
| GitHub | Hazır | `GITHUB_TOKEN` (salt okuma + issue) |
| Render | Hazır | `RENDER_API_KEY` |
| SwipeUp köprüsü | Hazır, anahtar bekliyor | `SWIPEUP_BRIDGE_URL`, `SWIPEUP_BRIDGE_KEY` |
| Consilia | Hazır | `CONSILIA_SERVICE_ROLE_KEY` |
| Yapay zekâ asistanı | Hazır | `OPENROUTER_API_KEY` |
| Expo | Yalnız bağlantı kaydı | `EXPO_TOKEN` |
| App Store Connect, Play Console, pazaryerleri | Bekliyor | Erişim bilgisi |
