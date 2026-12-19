import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config';

// Oturum tarayıcının yerel deposunda tutulur; sekme kapanınca da sürer ama süresi dolan erişim jetonu yenilenir.
// db.schema: tüm sorgular yalnız "vexora" şemasına gider; SwipeUp/ERP şemalarına bu istemciden erişim yoktur.
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  db: { schema: 'vexora' },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'vexora-auth' },
  global: { headers: { 'X-Client-Info': 'vexora-web' } },
});

export type Row = Record<string, any>;

export async function callHub<T = any>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('vexora-hub', { body: { action, params } });
  if (error) {
    let msg = error.message;
    try { const body = await (error as any).context?.json?.(); if (body?.error) msg = body.error; } catch { /* gövde yok */ }
    throw new Error(msg);
  }
  return data as T;
}

export async function logEvent(action: string, detail: Record<string, unknown> = {}) {
  try { await supabase.rpc('log_event', { p_action: action, p_detail: detail }); } catch { /* kayıt hatası girişi durdurmaz */ }
}
