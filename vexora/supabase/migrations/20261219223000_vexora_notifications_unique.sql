-- PostgREST "upsert" kısmi indeksle çalışmaz: tekrar önleme anahtarı için tam benzersizlik kısıtı (NULL'lar serbest).
drop index if exists vexora.notifications_dedupe;
alter table vexora.notifications add constraint notifications_dedupe_key unique (dedupe_key);
