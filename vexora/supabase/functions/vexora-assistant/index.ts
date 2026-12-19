// Merkezi yönetim asistanı. Veriyi kullanıcının KENDİ oturumuyla okur (RLS geçerli: yetkisi olmayan veriyi asistan da göremez).
// Asistan hiçbir şeyi kendisi değiştirmez: görev önerileri döndürür, kullanıcı "ekle" derse arayüz ekler.
// Para harcama, canlı dağıtım, silme gibi işlemler asistan tarafından yapılamaz; bunlar onay akışındadır.
import { guard, json, cors, env, fetchJson } from '../_shared/guard.ts';

async function pickModel(): Promise<string> {
  if (env('ASSISTANT_MODEL')) return env('ASSISTANT_MODEL');
  // Consilia'nın kendi seçtiği ücretsiz modellerden ilki
  const key = env('CONSILIA_SERVICE_ROLE_KEY');
  if (key) {
    try {
      const url = (env('CONSILIA_URL') || 'https://sdauprnbqfdikkrbcdcj.supabase.co') + '/rest/v1/model_pool?select=slug&active=eq.true&slug=like.*%3Afree&order=last_seen.desc&limit=1';
      const r = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (j?.[0]?.slug) return j[0].slug;
    } catch { /* yedek yok */ }
  }
  throw new Error('Asistan modeli tanımlı değil: ASSISTANT_MODEL ya da CONSILIA_SERVICE_ROLE_KEY gerekli.');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  const g = await guard(req); if (g instanceof Response) return g;
  const ctx = g;
  if (!env('OPENROUTER_API_KEY')) return json(req, { error: 'Erişim bekliyor: OPENROUTER_API_KEY tanımlı değil.' }, 503);
  let body: any; try { body = await req.json(); } catch { return json(req, { error: 'Geçersiz istek.' }, 400); }
  const question = String(body?.question || '').slice(0, 4000);
  const companySlug = body?.company ? String(body.company) : null;
  const history = Array.isArray(body?.history) ? body.history.slice(-8) : [];

  // Bağlam: yalnız kullanıcının görebildiği veriler (RLS)
  let cq = ctx.user.from('companies').select('id, slug, name, status, sector');
  if (companySlug) cq = cq.eq('slug', companySlug);
  const { data: companies } = await cq;
  const ids = (companies || []).map((c: any) => c.id);
  const since = new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10);
  const [metrics, tasks, fin, integ, notes, pan] = await Promise.all([
    ctx.user.from('metrics_latest').select('company_id, source, metric, value, value_text, captured_at').in('company_id', ids).limit(400),
    ctx.user.from('tasks').select('company_id, title, status, priority, due_date').in('company_id', ids).is('archived_at', null).neq('status', 'done').limit(100),
    ctx.user.from('fin_transactions').select('company_id, kind, amount, currency, category, occurred_on').in('company_id', ids).gte('occurred_on', since).is('archived_at', null).limit(500),
    ctx.user.from('integrations').select('company_id, provider, status, last_error, last_ok_at').in('company_id', ids),
    ctx.user.from('notifications').select('company_id, category, severity, title, created_at').is('read_at', null).order('created_at', { ascending: false }).limit(30),
    ctx.user.from('pan_setup_steps').select('area, title, status, due_date').is('archived_at', null).limit(50),
  ]);
  const name = Object.fromEntries((companies || []).map((c: any) => [c.id, c.name]));
  const ctxText = JSON.stringify({
    bugun: new Date().toISOString().slice(0, 10), sirketler: companies,
    olcumler: (metrics.data || []).map((m: any) => ({ sirket: name[m.company_id], kaynak: m.source, olcu: m.metric, deger: m.value ?? m.value_text, tarih: m.captured_at })),
    acik_gorevler: (tasks.data || []).map((t: any) => ({ ...t, company_id: undefined, sirket: name[t.company_id] })),
    son_31_gun_finans: (fin.data || []).map((t: any) => ({ ...t, company_id: undefined, sirket: name[t.company_id] })),
    entegrasyonlar: (integ.data || []).map((i: any) => ({ ...i, company_id: undefined, sirket: name[i.company_id] })),
    okunmamis_bildirimler: notes.data, panama_kurulum: pan.data,
  }).slice(0, 60000);

  const system = `Sen SWIPEVERSE PRIVATE (VEXORA) şirket yönetim asistanısın. Türkçe, kısa ve net yaz.
Kurallar:
- Yalnız aşağıdaki BAĞLAM verisine dayan. Veri yoksa "veri yok" de; asla sayı uydurma, tahmini gerçekmiş gibi sunma.
- Para harcama, canlı dağıtım, veri silme, kullanıcıya bildirim gönderme gibi işlemleri yapamazsın; gerekiyorsa yöneticinin onay vermesi gerektiğini söyle.
- Görev önerirken yanıtın sonuna yalnız şu biçimde bir JSON bloğu ekle: \`\`\`gorevler [{"sirket":"<slug>","baslik":"...","oncelik":"low|normal|high|urgent","son_tarih":"YYYY-MM-DD|null"}] \`\`\`
- PANAMA henüz kuruluş aşamasında; satış/müşteri verisi yoksa bunu belirt.
BAĞLAM: ${ctxText}`;
  const model = await pickModel();
  const r = await fetchJson('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', timeout: 60000,
    headers: { Authorization: `Bearer ${env('OPENROUTER_API_KEY')}`, 'Content-Type': 'application/json', 'X-Title': 'VEXORA' },
    body: JSON.stringify({ model, max_tokens: 1800, temperature: 0.3, messages: [{ role: 'system', content: system }, ...history.filter((h: any) => ['user', 'assistant'].includes(h?.role)).map((h: any) => ({ role: h.role, content: String(h.content).slice(0, 4000) })), { role: 'user', content: question || 'Günlük yönetici özetini hazırla: önemli değişiklikler, sorunlar, bekleyen işler, öneriler.' }] }),
  });
  const text: string = r?.choices?.[0]?.message?.content || '';
  let tasksOut: unknown[] = [];
  const m = text.match(/```gorevler\s*([\s\S]*?)```/);
  if (m) { try { const arr = JSON.parse(m[1]); if (Array.isArray(arr)) tasksOut = arr.slice(0, 10); } catch { /* biçim bozuk */ } }
  await ctx.admin.from('audit_log').insert({ actor: ctx.uid, actor_email: ctx.email, action: 'asistan_sorgusu', entity: 'asistan', entity_id: model, company_id: null, detail: { soru: question.slice(0, 300) } });
  return json(req, { text: text.replace(/```gorevler[\s\S]*?```/, '').trim(), tasks: tasksOut, model });
});
