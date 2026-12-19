// VEXORA entegrasyon merkezi. Tüm dış servis anahtarları burada (Supabase Edge Function Secrets) durur;
// tarayıcıya hiçbir anahtar gönderilmez. Her istek guard() ile doğrulanır; kritik işlemler yalnız onaylı talep üzerinden çalışır.
import { guard, json, cors, env, fetchJson, audit, type Ctx } from '../_shared/guard.ts';

const SECRETS = {
  swipeup: ['SWIPEUP_BRIDGE_URL', 'SWIPEUP_BRIDGE_KEY'],
  github: ['GITHUB_TOKEN'],
  render: ['RENDER_API_KEY'],
  hostinger: ['HOSTINGER_API_TOKEN'],
  supabase: ['SUPABASE_MGMT_TOKEN'],
  consilia: ['CONSILIA_SERVICE_ROLE_KEY'],
  expo: ['EXPO_TOKEN'],
  assistant: ['OPENROUTER_API_KEY'],
} as const;
const has = (k: keyof typeof SECRETS) => SECRETS[k].every((s) => !!env(s));
const missing = (k: keyof typeof SECRETS) => `Erişim bekliyor: ${SECRETS[k].join(', ')} tanımlı değil.`;

// ---------- SwipeUp (mevcut yönetim paneli API'si, köprü anahtarıyla) ----------
const SU_GET = /^(overview|users(\/[\w-]+)?|reports|appeals|verifications|content|orders|announcements|socialmedia(\/[\w-]+)?|workplan(\/[\w-]+)?|sunucu(\/[\w-]+)?|errors|growth(\/[\w-]+)?|funnel|asc(\/[\w-]+)?|iap(\/[\w-]+)?|fal|falai(\/[\w-]+)?|flags|support|feedback|yorumlar|songs|contests|quests|wheel|market|payouts|promos|influencer|tags|engage|event|economy|rooms|legal|hukuk(\/[\w-]+)?|audit|notes|nudge|aktivite|photomod|backups|play|ledger|muhasebe|refundreviews|cartpromos|maintenance)$/;
const SU_POST_DIRECT = /^(users\/[\w-]+\/(ban|unban|warn)|reports\/[\w-]+|appeals\/[\w-]+|verifications\/[\w-]+(\/[\w-]+)?|support\/[\w-]+|notes)$/;
async function swipeup(path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}, actor = '') {
  if (!has('swipeup')) throw new Error(missing('swipeup'));
  const base = env('SWIPEUP_BRIDGE_URL').replace(/\/$/, '');
  const qs = init.query ? '?' + new URLSearchParams(init.query).toString() : '';
  return fetchJson(`${base}/api/kopru/${path}${qs}`, {
    method: init.method || 'GET',
    headers: { 'X-Kopru-Anahtari': env('SWIPEUP_BRIDGE_KEY'), 'X-Kopru-Kullanici': actor.replace(/[^\w.@+-]/g, '').slice(0, 80), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
}

// ---------- GitHub ----------
const gh = (path: string, init: RequestInit = {}) => {
  if (!has('github')) throw new Error(missing('github'));
  return fetchJson(`https://api.github.com/${path}`, { ...init, headers: { Authorization: `Bearer ${env('GITHUB_TOKEN')}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'vexora', ...(init.headers || {}) } });
};
const REPO = /^ert545855-cloud\/[\w.-]+$/;

// ---------- Render ----------
const render = (path: string, init: RequestInit = {}) => {
  if (!has('render')) throw new Error(missing('render'));
  return fetchJson(`https://api.render.com/v1/${path}`, { ...init, headers: { Authorization: `Bearer ${env('RENDER_API_KEY')}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
};

// ---------- Hostinger ----------
const hostinger = (path: string) => {
  if (!has('hostinger')) throw new Error(missing('hostinger'));
  return fetchJson(`https://developers.hostinger.com/${path}`, { headers: { Authorization: `Bearer ${env('HOSTINGER_API_TOKEN')}`, Accept: 'application/json' } });
};

// ---------- Supabase Management ----------
const sbm = (path: string) => {
  if (!has('supabase')) throw new Error(missing('supabase'));
  return fetchJson(`https://api.supabase.com/v1/${path}`, { headers: { Authorization: `Bearer ${env('SUPABASE_MGMT_TOKEN')}` } });
};

// ---------- Consilia (kendi Supabase projesi, yalnız okuma + sınırlı yönetim) ----------
const CONSILIA_URL = () => env('CONSILIA_URL') || 'https://sdauprnbqfdikkrbcdcj.supabase.co';
async function consilia(path: string, init: RequestInit & { count?: boolean } = {}) {
  if (!has('consilia')) throw new Error(missing('consilia'));
  const key = env('CONSILIA_SERVICE_ROLE_KEY');
  const r = await fetch(`${CONSILIA_URL()}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(12000), headers: { apikey: key, Authorization: `Bearer ${key}`, ...(init.count ? { Prefer: 'count=exact', Range: '0-0' } : {}), ...(init.body ? { 'Content-Type': 'application/json', Prefer: 'return=representation' } : {}) } });
  if (!r.ok) throw new Error(`Consilia ${r.status}: ${(await r.text()).slice(0, 200)}`);
  if (init.count) return Number((r.headers.get('content-range') || '*/0').split('/')[1] || 0);
  return r.json();
}

// ---------- Ölçüm toplama (yalnız gerçek kaynaklar) ----------
type M = { metric: string; value?: number | null; value_text?: string | null; meta?: Record<string, unknown> };
async function companyIds(ctx: Ctx) {
  const { data } = await ctx.admin.from('companies').select('id, slug');
  return Object.fromEntries((data || []).map((c: any) => [c.slug, c.id])) as Record<string, string>;
}
async function setIntegration(ctx: Ctx, companyId: string, provider: string, ok: boolean | null, err?: string) {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { last_checked_at: now, status: ok === null ? 'pending_access' : ok ? 'ok' : 'error', last_error: ok ? null : err || null };
  if (ok) patch.last_ok_at = now;
  await ctx.admin.from('integrations').update(patch).eq('company_id', companyId).eq('provider', provider);
}
async function putMetrics(ctx: Ctx, companyId: string, source: string, ms: M[]) {
  if (!ms.length) return;
  await ctx.admin.from('metrics').insert(ms.map((m) => ({ company_id: companyId, source, metric: m.metric, value: m.value ?? null, value_text: m.value_text ?? null, meta: m.meta || {} })));
}
async function recent(ctx: Ctx, companyId: string, source: string, minutes: number) {
  const { data } = await ctx.admin.from('metrics').select('captured_at').eq('company_id', companyId).eq('source', source).order('captured_at', { ascending: false }).limit(1);
  return data?.[0] && Date.now() - new Date(data[0].captured_at).getTime() < minutes * 60000;
}

async function collect(ctx: Ctx, force: boolean) {
  const ids = await companyIds(ctx);
  const out: Record<string, string> = {};
  const step = async (slug: string, source: string, provider: string, key: keyof typeof SECRETS, fn: () => Promise<M[]>, every = 5) => {
    const cid = ids[slug]; if (!cid) return;
    if (!has(key)) { await setIntegration(ctx, cid, provider, null); out[`${slug}.${source}`] = 'erişim bekliyor'; return; }
    if (!force && await recent(ctx, cid, source, every)) { out[`${slug}.${source}`] = 'güncel'; return; }
    try { const ms = await fn(); await putMetrics(ctx, cid, source, ms); await setIntegration(ctx, cid, provider, true); out[`${slug}.${source}`] = 'ok'; }
    catch (e) { await setIntegration(ctx, cid, provider, false, String((e as Error).message).slice(0, 300)); out[`${slug}.${source}`] = 'hata: ' + (e as Error).message; }
  };

  await Promise.all([
    step('swipeup', 'swipeup', 'swipeup_bridge', 'swipeup', async () => {
      const o = await swipeup('overview', {}, ctx.email);
      const pick = ['users', 'newToday', 'new7', 'online', 'active24', 'banned', 'messagesToday', 'posts', 'reportsOpen', 'appealsOpen', 'verifyOpen', 'flagsOpen', 'ordersOpen', 'payoutsOpen', 'supportOpen', 'errorsOpen', 'plusUsers', 'verifiedUsers', 'falPending', 'legalOpen', 'maintenance', 'income', 'expense', 'mediaMB'];
      return [...pick.filter((k) => typeof o?.[k] === 'number').map((k) => ({ metric: k, value: o[k] })), { metric: 'series', value_text: null, meta: o?.series || {} }];
    }),
    ...([['swipeup', 'srv-dbu8ijbrjlhs739ud2k0'], ['consilia', 'srv-dcgr8hdbedkc73c9h4j0']] as const).map(([slug, id]) => step(slug, 'render', 'render', 'render', async () => {
      const s = await render(`services/${id}`);
      const d = await render(`services/${id}/deploys?limit=1`);
      const dep = d?.[0]?.deploy || d?.[0];
      return [
        { metric: 'suspended', value_text: s?.suspended, value: s?.suspended === 'not_suspended' ? 0 : 1 },
        { metric: 'last_deploy', value_text: dep?.status || null, meta: { id: dep?.id, finishedAt: dep?.finishedAt, commit: dep?.commit?.message?.slice(0, 120) } },
      ];
    })),
    ...([['swipeverse', 'ert545855-cloud/swipeverse-site'], ['swipeup', 'ert545855-cloud/JAHDFJLGBPOCGDRJG45222'], ['clubempire', 'ert545855-cloud/clubempire'], ['panama', 'ert545855-cloud/PANAMA'], ['consilia', 'ert545855-cloud/yapayzz']] as const).map(([slug, repo]) => step(slug, 'github', 'github', 'github', async () => {
      const [prs, issues, runs, rel] = await Promise.all([
        gh(`search/issues?q=${encodeURIComponent(`repo:${repo} is:pr is:open`)}&per_page=1`),
        gh(`search/issues?q=${encodeURIComponent(`repo:${repo} is:issue is:open`)}&per_page=1`),
        gh(`repos/${repo}/actions/runs?per_page=1`).catch(() => null),
        gh(`repos/${repo}/releases?per_page=1`).catch(() => []),
      ]);
      const run = runs?.workflow_runs?.[0];
      return [
        { metric: 'open_prs', value: prs.total_count }, { metric: 'open_issues', value: issues.total_count },
        { metric: 'last_run', value_text: run ? `${run.name}: ${run.conclusion || run.status}` : null, meta: run ? { url: run.html_url, at: run.updated_at } : {} },
        { metric: 'latest_release', value_text: rel?.[0]?.tag_name || null, meta: rel?.[0] ? { url: rel[0].html_url, at: rel[0].published_at } : {} },
      ];
    }, 10)),
    step('consilia', 'consilia', 'consilia', 'consilia', async () => {
      const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
      const since = new Date(Date.now() - 86400000).toISOString();
      const [users, convs, msgsToday, premium, fails, tele, feedback, models] = await Promise.all([
        consilia('profiles?select=id', { count: true }),
        consilia('conversations?select=id', { count: true }),
        consilia(`messages?select=id&created_at=gte.${since}`, { count: true }),
        consilia(`subscriptions?select=user_id&until=gte.${new Date().toISOString()}`, { count: true }),
        consilia(`ai_telemetry?select=id&status=neq.ok&created_at=gte.${since}`, { count: true }),
        consilia(`ai_telemetry?select=input_tokens,output_tokens,cost_usd&created_at=gte.${since}&limit=5000`),
        consilia('feedback?select=message_id&reviewed=eq.false', { count: true }),
        consilia('model_pool?select=slug&active=eq.true', { count: true }),
      ]);
      const tokens = (tele as any[]).reduce((a, t) => a + (t.input_tokens || 0) + (t.output_tokens || 0), 0);
      const cost = (tele as any[]).reduce((a, t) => a + Number(t.cost_usd || 0), 0);
      const calls = (tele as any[]).length;
      return [
        { metric: 'users', value: users as number }, { metric: 'conversations', value: convs as number }, { metric: 'messages24h', value: msgsToday as number },
        { metric: 'premium', value: premium as number }, { metric: 'ai_calls24h', value: calls }, { metric: 'ai_errors24h', value: fails as number },
        { metric: 'error_rate24h', value: calls ? Math.round(((fails as number) / calls) * 1000) / 10 : null },
        { metric: 'tokens24h', value: tokens }, { metric: 'cost_usd24h', value: Math.round(cost * 10000) / 10000 },
        { metric: 'feedback_open', value: feedback as number }, { metric: 'active_models', value: models as number }, { metric: 'day', value_text: day },
      ];
    }),
    step('swipeverse', 'hostinger', 'hostinger', 'hostinger', async () => {
      const list = await hostinger('api/domains/v1/portfolio');
      const items = Array.isArray(list) ? list : list?.data || [];
      return items.map((d: any) => ({ metric: `domain:${d.domain}`, value_text: d.status || null, meta: { expires_at: d.expires_at, created_at: d.created_at } }));
    }, 60),
    ...([['swipeup', 'hzdgexespetqktkekhco'], ['consilia', 'sdauprnbqfdikkrbcdcj']] as const).map(([slug, ref]) => step(slug, 'supabase', 'supabase', 'supabase', async () => {
      const h = await sbm(`projects/${ref}/health?services=auth,db,rest,storage,realtime`);
      const bad = (h as any[]).filter((x) => !x.healthy).map((x) => x.name);
      return [{ metric: 'healthy', value: bad.length ? 0 : 1, value_text: bad.length ? `Sorunlu: ${bad.join(', ')}` : 'Tüm servisler sağlıklı', meta: { services: h } }];
    })),
  ]);
  return out;
}


// ---------- Bildirim taraması (tekrarsız: her olay için günlük tek kayıt) ----------
async function scanNotifications(ctx: Ctx) {
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const inDays = (n: number) => new Date(Date.now() + 3 * 3600000 + n * 86400000).toISOString().slice(0, 10);
  const out: Record<string, unknown>[] = [];
  const add = (company_id: string | null, category: string, severity: string, title: string, body: string, link: string, key: string) =>
    out.push({ company_id, category, severity, title, body, link, dedupe_key: `${key}:${today}` });
  const [rec, tax, tasks, integ, vars, mov, domains] = await Promise.all([
    ctx.admin.from('fin_recurring').select('*').eq('active', true).is('archived_at', null).not('next_due', 'is', null).lte('next_due', inDays(14)),
    ctx.admin.from('fin_tax_calendar').select('*').eq('status', 'pending').is('archived_at', null).lte('due_date', inDays(7)),
    ctx.admin.from('tasks').select('id, company_id, title, due_date').is('archived_at', null).neq('status', 'done').lt('due_date', today),
    ctx.admin.from('integrations').select('*').eq('status', 'error'),
    ctx.admin.from('pan_variants').select('id, company_id, sku, min_stock').gt('min_stock', 0).is('archived_at', null),
    ctx.admin.from('pan_stock').select('variant_id, qty'),
    ctx.admin.from('metrics_latest').select('company_id, metric, value_text, meta').eq('source', 'hostinger'),
  ]);
  for (const r of rec.data || []) if (r.next_due <= inDays(r.remind_days ?? 3)) add(r.company_id, 'odeme', r.next_due < today ? 'critical' : 'warning', `Yaklaşan ödeme: ${r.name}`, `${r.amount} ${r.currency} · son tarih ${r.next_due}`, '/merkez/finans', `rec:${r.id}`);
  for (const t of tax.data || []) add(t.company_id, 'vergi', t.due_date < today ? 'critical' : 'warning', `Vergi: ${t.title}`, `Son tarih ${t.due_date}`, '/merkez/finans', `tax:${t.id}`);
  for (const t of tasks.data || []) add(t.company_id, 'gorev', 'warning', `Gecikmiş görev: ${t.title}`, `Son tarih ${t.due_date}`, '/merkez/proje', `task:${t.id}`);
  for (const i of integ.data || []) add(i.company_id, 'kesinti', 'critical', `Bağlantı hatası: ${i.label}`, String(i.last_error || '').slice(0, 200), '/merkez/teknoloji', `int:${i.id}`);
  const qty: Record<string, number> = {}; for (const m of mov.data || []) qty[m.variant_id] = (qty[m.variant_id] || 0) + m.qty;
  for (const v of vars.data || []) if ((qty[v.id] || 0) <= v.min_stock) add(v.company_id, 'stok', 'warning', `Kritik stok: ${v.sku}`, `Kalan ${qty[v.id] || 0}, eşik ${v.min_stock}`, '/sirket/panama', `stock:${v.id}`);
  for (const d of domains.data || []) { const exp = d.meta?.expires_at; if (exp && exp.slice(0, 10) <= inDays(30)) add(d.company_id, 'alan_adi', 'warning', `Alan adı yenileme: ${d.metric.replace('domain:', '')}`, `Bitiş ${exp.slice(0, 10)}`, '/merkez/teknoloji', `dom:${d.metric}`); }
  if (out.length) await ctx.admin.from('notifications').upsert(out, { onConflict: 'dedupe_key', ignoreDuplicates: true });
  return out.length;
}

// ---------- Onaylı kritik işlemi yürüt ----------
async function executeApproval(ctx: Ctx, id: string) {
  if (ctx.role !== 'owner') throw new Error('Kritik işlemleri yalnız sahip yürütebilir.');
  const { data: a, error } = await ctx.admin.from('approvals').select('*').eq('id', id).single();
  if (error || !a) throw new Error('Onay talebi bulunamadı.');
  if (a.status !== 'approved') throw new Error('Talep onaylanmış durumda değil.');
  if (Date.now() - new Date(a.decided_at).getTime() > 30 * 60000) { await ctx.admin.from('approvals').update({ status: 'expired' }).eq('id', id); throw new Error('Onayın süresi doldu (30 dk). Yeniden onay iste.'); }
  // Aynı talep iki kez çalışmasın: önce durumu kilitle
  const { data: locked } = await ctx.admin.from('approvals').update({ status: 'executed', result: { started: new Date().toISOString() } }).eq('id', id).eq('status', 'approved').select().single();
  if (!locked) throw new Error('Talep zaten yürütüldü.');
  const p = a.payload || {};
  let result: unknown;
  try {
    switch (a.kind) {
      case 'render_restart': result = await render(`services/${p.serviceId}/restart`, { method: 'POST' }); break;
      case 'render_deploy': result = await render(`services/${p.serviceId}/deploys`, { method: 'POST', body: JSON.stringify(p.commitId ? { commitId: p.commitId } : {}) }); break;
      case 'render_rollback': result = await render(`services/${p.serviceId}/rollback`, { method: 'POST', body: JSON.stringify({ deployId: p.deployId }) }); break;
      case 'swipeup_announcement': result = await swipeup('announcements', { method: 'POST', body: p.body }, ctx.email); break;
      case 'swipeup_content_delete': result = await swipeup(`content/${encodeURIComponent(p.contentId)}`, { method: 'DELETE' }, ctx.email); break;
      case 'swipeup_maintenance': result = await swipeup('maintenance', { method: 'PUT', body: p.body }, ctx.email); break;
      default: throw new Error('Bilinmeyen işlem türü.');
    }
    await ctx.admin.from('approvals').update({ result: { ok: true, at: new Date().toISOString(), response: result } }).eq('id', id);
    await audit(ctx, 'kritik_işlem_yürütüldü', 'approvals', id, a.company_id, { kind: a.kind });
    return { ok: true };
  } catch (e) {
    await ctx.admin.from('approvals').update({ status: 'failed', result: { ok: false, error: (e as Error).message } }).eq('id', id);
    await audit(ctx, 'kritik_işlem_başarısız', 'approvals', id, a.company_id, { kind: a.kind, error: (e as Error).message });
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Yalnız POST.' }, 405);
  const g = await guard(req); if (g instanceof Response) return g;
  const ctx = g;
  let body: any; try { body = await req.json(); } catch { return json(req, { error: 'Geçersiz istek.' }, 400); }
  const { action, params = {} } = body || {};
  const admins = ['owner', 'admin'];
  try {
    switch (action) {
      case 'config.status':
        return json(req, Object.fromEntries(Object.keys(SECRETS).map((k) => [k, has(k as keyof typeof SECRETS)])));
      case 'refresh':
        { const result = await collect(ctx, !!params.force && admins.includes(ctx.role)); let notes = 0; try { notes = await scanNotifications(ctx); } catch { /* tarama hatası özeti durdurmaz */ } return json(req, { ok: true, result, notes }); }
      case 'swipeup.get': {
        if (!admins.includes(ctx.role)) return json(req, { error: 'SwipeUp verisi için yönetici yetkisi gerekli.' }, 403);
        const path = String(params.path || ''); if (!SU_GET.test(path)) return json(req, { error: 'Bu SwipeUp bölümü izinli değil.' }, 400);
        return json(req, await swipeup(path, { query: params.query || undefined }, ctx.email));
      }
      case 'swipeup.action': {
        if (!admins.includes(ctx.role)) return json(req, { error: 'Yetki yok.' }, 403);
        const path = String(params.path || ''); if (!SU_POST_DIRECT.test(path)) return json(req, { error: 'Bu işlem doğrudan yapılamaz; onay talebi oluştur.' }, 400);
        const r = await swipeup(path, { method: 'POST', body: params.body || {} }, ctx.email);
        await audit(ctx, 'swipeup_işlem', 'swipeup', path, null, { body: params.body || {} });
        return json(req, r);
      }
      case 'github.get': {
        const repo = String(params.repo || ''); if (!REPO.test(repo)) return json(req, { error: 'Depo izinli değil.' }, 400);
        const kind = String(params.kind || 'pulls');
        const path = kind === 'pulls' ? `repos/${repo}/pulls?state=open&per_page=30` : kind === 'issues' ? `repos/${repo}/issues?state=open&per_page=30` : kind === 'runs' ? `repos/${repo}/actions/runs?per_page=15` : kind === 'releases' ? `repos/${repo}/releases?per_page=15` : kind === 'commits' ? `repos/${repo}/commits?per_page=15` : '';
        if (!path) return json(req, { error: 'Bilinmeyen tür.' }, 400);
        return json(req, await gh(path));
      }
      case 'github.issue': {
        if (!admins.includes(ctx.role)) return json(req, { error: 'Yetki yok.' }, 403);
        const repo = String(params.repo || ''); if (!REPO.test(repo)) return json(req, { error: 'Depo izinli değil.' }, 400);
        const r = await gh(`repos/${repo}/issues`, { method: 'POST', body: JSON.stringify({ title: String(params.title || '').slice(0, 200), body: String(params.body || '').slice(0, 5000) }) });
        await audit(ctx, 'github_issue_açıldı', 'github', r.html_url, params.companyId || null, { repo });
        return json(req, { url: r.html_url, number: r.number });
      }
      case 'render.get': {
        const kind = String(params.kind || 'services');
        if (kind === 'services') return json(req, await render('services?limit=50'));
        const id = String(params.serviceId || ''); if (!/^srv-[a-z0-9]+$/.test(id)) return json(req, { error: 'Geçersiz servis.' }, 400);
        if (kind === 'deploys') return json(req, await render(`services/${id}/deploys?limit=10`));
        if (kind === 'events') return json(req, await render(`services/${id}/events?limit=20`));
        return json(req, { error: 'Bilinmeyen tür.' }, 400);
      }
      case 'hostinger.domains': return json(req, await hostinger('api/domains/v1/portfolio'));
      case 'consilia.models': return json(req, await consilia('model_pool?select=slug,name,vision,context,active,last_seen&order=active.desc,name.asc'));
      case 'consilia.scores': return json(req, await consilia('model_scores?select=*&order=score.desc&limit=50'));
      case 'consilia.feedback': return json(req, await consilia('feedback?select=vote,reason,note,skill,model,reviewed,created_at&order=created_at.desc&limit=50'));
      case 'consilia.telemetry': return json(req, await consilia(`ai_telemetry?select=kind,provider,model,status,duration_ms,input_tokens,output_tokens,cost_usd,created_at&order=created_at.desc&limit=200`));
      case 'consilia.setModel': {
        if (ctx.role !== 'owner') return json(req, { error: 'Yalnız sahip.' }, 403);
        const slug = String(params.slug || ''); if (!/^[\w./:-]{3,120}$/.test(slug)) return json(req, { error: 'Geçersiz model.' }, 400);
        const r = await consilia(`model_pool?slug=eq.${encodeURIComponent(slug)}`, { method: 'PATCH', body: JSON.stringify({ active: !!params.active }) });
        await audit(ctx, 'consilia_model_durumu', 'consilia.model_pool', slug, null, { active: !!params.active });
        return json(req, r);
      }
      case 'member.invite': {
        if (ctx.role !== 'owner') return json(req, { error: 'Yalnız sahip üye davet edebilir.' }, 403);
        const email = String(params.email || '').trim().toLowerCase();
        const role = String(params.role || 'viewer');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !['admin', 'manager', 'staff', 'viewer'].includes(role)) return json(req, { error: 'Geçersiz e-posta ya da rol.' }, 400);
        const { data: inv, error } = await ctx.admin.auth.admin.inviteUserByEmail(email, { redirectTo: 'https://vexora-k7m9.swipeverse.net/' });
        if (error) return json(req, { error: error.message }, 400);
        const { error: e2 } = await ctx.admin.from('members').insert({ user_id: inv.user.id, display_name: String(params.name || email).slice(0, 80), role });
        if (e2) return json(req, { error: e2.message }, 400);
        const comps: string[] = Array.isArray(params.companies) ? params.companies : [];
        if (comps.length) await ctx.admin.from('company_members').insert(comps.map((c) => ({ company_id: c, user_id: inv.user.id, role: params.companyRole === 'editor' ? 'editor' : params.companyRole === 'manager' ? 'manager' : 'viewer' })));
        await audit(ctx, 'üye_davet_edildi', 'members', inv.user.id, null, { email, role });
        return json(req, { ok: true });
      }
      case 'approval.execute': return json(req, await executeApproval(ctx, String(params.id || '')));
      default: return json(req, { error: 'Bilinmeyen işlem.' }, 400);
    }
  } catch (e) {
    return json(req, { error: (e as Error).message }, 502);
  }
});
