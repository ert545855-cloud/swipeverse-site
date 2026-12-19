# Yedekleme ve geri dönüş

## Arayüz
- Her derleme `vexora-dist` dalında ayrı bir commit'tir.
- Geri almak için: `vexora` dalında hatalı commit'i `git revert` et ve gönder; CI testten geçen yeni derlemeyi `vexora-dist`'e ekler, Hostinger'da `vexora-app` klasörüne git dağıtımı tekrar çalıştırılır.
- Acil durumda alt alan adı Hostinger'dan kaldırılabilir; ana site etkilenmez.

## Veritabanı
- Tüm değişiklikler `supabase/migrations` altında. VEXORA yalnız `vexora` şemasına ve `vexora-*` bucket'larına yazar; SwipeUp tablolarına dokunmaz.
- Supabase günlük yedeği (planın kapsamı kadar) projede alınır. Önemli değişiklikten önce: `pg_dump --schema=vexora`.
- Tam kaldırma (yalnız onayla, geri döndürülemez): `drop schema vexora cascade;` ve `vexora-docs`, `vexora-logos` bucket'larının silinmesi.

## Edge Functions
- Kaynak `supabase/functions` altında; önceki sürüme dönmek için ilgili commit'teki dosyayla yeniden deploy edilir.
