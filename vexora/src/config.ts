// Herkese açık yapılandırma. Buradaki anahtar Supabase'in "publishable" anahtarıdır: tarayıcıda durmak üzere tasarlanmıştır,
// tek başına hiçbir veriye erişim vermez (tüm tablolar RLS + iki aşamalı doğrulama + üyelik ister). Gizli anahtar burada YOKTUR.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://hzdgexespetqktkekhco.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_IA1oErZgc-DOm5Vu5TVXVw_FdBT4K-h';
export const APP_NAME = 'SWIPEVERSE PRIVATE';
export const CODE_NAME = 'VEXORA';
export const APP_ORIGIN = 'https://vexora-k7m9.swipeverse.net';
