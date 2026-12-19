// Ortak güvenlik katmanı: yalnız VEXORA adresinden gelen, iki aşamalı doğrulamalı (aal2) ve etkin üye olan istekler geçer.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const ORIGINS = new Set([
  'https://vexora-k7m9.swipeverse.net',
  ...(Deno.env.get('VEXORA_DEV_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean),
]);
export function cors(req: Request): Record<string, string> {
  const o = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.has(o) ? o : 'https://vexora-k7m9.swipeverse.net',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}
export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' } });

// deno-lint-ignore no-explicit-any
export type Ctx = { user: SupabaseClient<any, any, any>; admin: SupabaseClient<any, any, any>; uid: string; email: string; role: string };

export async function guard(req: Request): Promise<Ctx | Response> {
  const origin = req.headers.get('origin');
  if (origin && !ORIGINS.has(origin)) return json(req, { error: 'İzin verilmeyen kaynak.' }, 403);
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return json(req, { error: 'Oturum gerekli.' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const user = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, db: { schema: 'vexora' }, auth: { persistSession: false } });
  const { data: claims, error } = await user.auth.getClaims(token);
  if (error || !claims?.claims?.sub) return json(req, { error: 'Oturum geçersiz.' }, 401);
  if (claims.claims.aal !== 'aal2') return json(req, { error: 'İki aşamalı doğrulama gerekli.' }, 403);
  const { data: role } = await user.rpc('my_role');
  if (!role) return json(req, { error: 'Bu hesabın VEXORA yetkisi yok.' }, 403);
  const admin = createClient(url, service, { db: { schema: 'vexora' }, auth: { persistSession: false } });
  return { user, admin, uid: claims.claims.sub as string, email: String(claims.claims.email || ''), role: String(role) };
}

export async function audit(ctx: Ctx, action: string, entity: string, entityId: string | null, companyId: string | null, detail: Record<string, unknown> = {}) {
  await ctx.admin.from('audit_log').insert({ actor: ctx.uid, actor_email: ctx.email, action, entity, entity_id: entityId, company_id: companyId, detail });
}

export const env = (k: string) => (Deno.env.get(k) || '').trim();
export async function fetchJson(url: string, init: RequestInit & { timeout?: number } = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeout ?? 12000) });
  const text = await r.text();
  let body: any = text; try { body = JSON.parse(text); } catch { /* düz metin */ }
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}: ${typeof body === 'string' ? body.slice(0, 200) : body?.message || body?.error || JSON.stringify(body).slice(0, 200)}`);
  return body;
}
