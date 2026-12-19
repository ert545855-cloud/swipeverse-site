import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shell, CENTERS } from '../components/Shell';
import { useCompanies, useMetrics, useRealtime, logoOf, type Company } from '../lib/data';
import { supabase, callHub } from '../lib/supabase';
import { usePrefs } from '../lib/prefs';
import { useAuth } from '../lib/auth';
import { num, money, ago, today } from '../lib/format';
import { Loader, useToast } from '../components/ui';

type Stat = { v: string; l: string };
type TileModel = { key: string; to: string; title: string; sub: string; logo?: string | null; glyph?: string; color?: string; color2?: string; cls?: string;
  status: 'ok' | 'warn' | 'bad' | 'idle'; statusText: string; stats: Stat[]; pending: number; badge: number };

export default function Home() {
  const nav = useNavigate();
  const toast = useToast();
  const { member } = useAuth();
  const { prefs, save } = usePrefs();
  const { data: companies, reload: reloadCompanies } = useCompanies();
  const metrics = useMetrics();
  const [integ, setInteg] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const loadCounts = useCallback(async () => {
    const month = today().slice(0, 7) + '-01';
    const [ig, tasks, notes, emp, cont, docs, appr, fin, pan] = await Promise.all([
      supabase.from('integrations').select('company_id, provider, status, last_ok_at, last_error'),
      supabase.from('tasks').select('company_id, status, due_date').is('archived_at', null).neq('status', 'done'),
      supabase.from('notifications').select('company_id').is('read_at', null),
      supabase.from('hr_employees').select('id', { count: 'exact', head: true }).is('archived_at', null).neq('status', 'left'),
      supabase.from('mkt_content').select('status').is('archived_at', null).in('status', ['review', 'approved', 'scheduled']),
      supabase.from('documents').select('id', { count: 'exact', head: true }).is('archived_at', null),
      supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('fin_transactions').select('kind, amount, currency').gte('occurred_on', month).is('archived_at', null),
      supabase.from('pan_setup_steps').select('status').is('archived_at', null),
    ]);
    setInteg(ig.data || []);
    const c: Record<string, number> = {};
    for (const t of tasks.data || []) { c['task:' + t.company_id] = (c['task:' + t.company_id] || 0) + 1; c.tasks = (c.tasks || 0) + 1; if (t.due_date && t.due_date < today()) c.overdue = (c.overdue || 0) + 1; }
    for (const n of notes.data || []) { c['note:' + n.company_id] = (c['note:' + n.company_id] || 0) + 1; c.notes = (c.notes || 0) + 1; }
    c.employees = emp.count || 0; c.content = cont.data?.length || 0; c.review = (cont.data || []).filter((x: any) => x.status === 'review').length;
    c.docs = docs.count || 0; c.approvals = appr.count || 0;
    for (const t of (fin.data || []).filter((x: any) => x.currency === 'TRY')) c[t.kind] = (c[t.kind] || 0) + Number(t.amount);
    c.panTotal = pan.data?.length || 0; c.panDone = (pan.data || []).filter((x: any) => x.status === 'done').length;
    setCounts(c);
  }, []);

  const refresh = useCallback(async (force = false) => {
    setBusy(true);
    try { await callHub('refresh', { force }); } catch (e) { toast('Canlı veriler alınamadı: ' + (e as Error).message, true); }
    await Promise.all([metrics.reload(), loadCounts()]);
    setBusy(false);
  }, [loadCounts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadCounts(); refresh(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useRealtime(['notifications', 'approvals', 'metrics', 'companies'], useCallback(() => { loadCounts(); metrics.reload(); reloadCompanies(); }, [loadCounts])); // eslint-disable-line react-hooks/exhaustive-deps

  const tiles = useMemo<TileModel[]>(() => {
    if (!companies) return [];
    const m = (c: Company, src: string, k: string) => metrics.get(c.id, src, k);
    const v = (c: Company, src: string, k: string) => { const x = m(c, src, k); return x?.value != null ? num(Number(x.value)) : '—'; };
    const brand = companies.filter((c) => c.kind === 'brand' && c.status !== 'archived').map<TileModel>((c) => {
      const ig = integ.filter((i) => i.company_id === c.id);
      const bad = ig.filter((i) => i.status === 'error'), ok = ig.filter((i) => i.status === 'ok'), wait = ig.filter((i) => i.status === 'pending_access');
      const status = bad.length ? 'bad' : ok.length && !wait.length ? 'ok' : ok.length ? 'warn' : 'idle';
      const statusText = bad.length ? `${bad.length} bağlantıda hata` : !ok.length ? 'Erişim bekliyor' : wait.length ? `${ok.length}/${ig.length} bağlantı çalışıyor` : 'Tüm bağlantılar çalışıyor';
      let stats: Stat[] = [];
      if (c.slug === 'swipeup') stats = [{ v: v(c, 'swipeup', 'users'), l: 'Kullanıcı' }, { v: v(c, 'swipeup', 'online'), l: 'Çevrim içi' }, { v: v(c, 'swipeup', 'reportsOpen'), l: 'Açık şikayet' }];
      else if (c.slug === 'consilia') stats = [{ v: v(c, 'consilia', 'users'), l: 'Kullanıcı' }, { v: v(c, 'consilia', 'messages24h'), l: 'Mesaj (24 sa)' }, { v: m(c, 'consilia', 'error_rate24h')?.value != null ? `%${m(c, 'consilia', 'error_rate24h')!.value}` : '—', l: 'Hata oranı' }];
      else if (c.slug === 'panama') stats = [{ v: `${counts.panDone || 0}/${counts.panTotal || 0}`, l: 'Kuruluş adımı' }, { v: 'Hazırlık', l: 'Mod' }, { v: v(c, 'github', 'open_prs'), l: 'Açık PR' }];
      else stats = [{ v: v(c, 'github', 'open_prs'), l: 'Açık PR' }, { v: v(c, 'github', 'open_issues'), l: 'Açık issue' }, { v: m(c, 'github', 'latest_release')?.value_text || '—', l: 'Son sürüm' }];
      const pend = (counts['task:' + c.id] || 0) + (c.slug === 'swipeup' ? ['reportsOpen', 'appealsOpen', 'verifyOpen', 'supportOpen'].reduce((a, k) => a + Number(m(c, 'swipeup', k)?.value || 0), 0) : 0);
      return { key: 'c:' + c.slug, to: `/sirket/${c.slug}`, title: c.name, sub: c.status === 'setup' ? `${c.sector || ''} · kuruluş modu` : c.sector || '', logo: logoOf(c), color: c.colors.accent || c.colors.primary, color2: c.colors.primary, cls: c.slug === 'panama' ? 'panama' : '', status, statusText, stats, pending: pend, badge: counts['note:' + c.id] || 0 };
    });
    const holding = companies.find((c) => c.kind === 'holding');
    const igAll = integ; const okAll = igAll.filter((i) => i.status === 'ok').length; const badAll = igAll.filter((i) => i.status === 'error').length;
    const center = (to: string, stats: Stat[], status: TileModel['status'] = 'ok', statusText = 'Hazır', pending = 0): TileModel => {
      const c = CENTERS.find((x) => x.to === to)!;
      return { key: 'm:' + to, to, title: c.label, sub: 'Tüm markalar', glyph: c.icon, color: '#7c5cff', status, statusText, stats, pending, badge: 0 };
    };
    const centers: TileModel[] = [
      center('/merkez/finans', [{ v: money(counts.income || 0), l: 'Bu ay gelir (₺)' }, { v: money(counts.expense || 0), l: 'Bu ay gider (₺)' }, { v: money((counts.income || 0) - (counts.expense || 0)), l: 'Net' }]),
      center('/merkez/ik', [{ v: num(counts.employees || 0), l: 'Çalışan' }, { v: '—', l: '' }, { v: '—', l: '' }].slice(0, 1)),
      center('/merkez/pazarlama', [{ v: num(counts.content || 0), l: 'Planlı içerik' }, { v: num(counts.review || 0), l: 'Onay bekleyen' }], 'ok', 'Hazır', counts.review || 0),
      center('/merkez/proje', [{ v: num(counts.tasks || 0), l: 'Açık görev' }, { v: num(counts.overdue || 0), l: 'Gecikmiş' }], counts.overdue ? 'warn' : 'ok', counts.overdue ? 'Gecikmiş görev var' : 'Hazır', counts.tasks || 0),
      center('/merkez/teknoloji', [{ v: `${okAll}/${igAll.length}`, l: 'Bağlantı çalışıyor' }, { v: num(counts.approvals || 0), l: 'Onay bekleyen' }], badAll ? 'bad' : okAll ? 'ok' : 'idle', badAll ? `${badAll} bağlantıda hata` : okAll ? 'İzleniyor' : 'Erişim bekliyor', counts.approvals || 0),
      center('/merkez/dokuman', [{ v: num(counts.docs || 0), l: 'Belge' }]),
      center('/merkez/asistan', [{ v: 'Consilia', l: 'Altyapı' }]),
      center('/merkez/rapor', [{ v: 'Excel · PDF', l: 'Dışa aktarım' }]),
    ];
    void holding;
    const all = [...brand, ...centers, { key: 'add', to: '/yeni-sirket', title: 'Yeni şirket ekle', sub: '', status: 'idle', statusText: '', stats: [], pending: 0, badge: 0 } as TileModel];
    const order = prefs.tile_order;
    return all.filter((t) => !prefs.hidden_tiles.includes(t.key)).sort((a, b) => {
      const ia = order.indexOf(a.key), ib = order.indexOf(b.key);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
  }, [companies, metrics.data, integ, counts, prefs.tile_order, prefs.hidden_tiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (from: string, to: string) => {
    const keys = tiles.map((t) => t.key);
    const a = keys.indexOf(from), b = keys.indexOf(to); if (a < 0 || b < 0) return;
    keys.splice(b, 0, keys.splice(a, 1)[0]); save({ tile_order: keys });
  };
  const lastSync = metrics.data?.reduce((a, x) => (x.captured_at > a ? x.captured_at : a), '') || null;
  const hour = Number(new Intl.DateTimeFormat('tr-TR', { hour: 'numeric', timeZone: 'Europe/Istanbul' }).format(new Date()));
  const greet = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';

  return (
    <Shell title="Ana ekran" actions={<>
      <button className="btn sm" onClick={() => save({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })} aria-label="Temayı değiştir">◐</button>
      <button className={`btn sm${edit ? ' primary' : ''}`} onClick={() => setEdit((x) => !x)}>{edit ? 'Bitti' : 'Düzenle'}</button>
    </>}>
      <div className="hero">
        <div><h2>{greet}, {member?.display_name?.split(' ')[0]}</h2><p>Tüm şirketlerin tek ekranda. {lastSync ? `Canlı veriler ${ago(lastSync)} alındı.` : 'Canlı veri bağlantıları için Teknoloji merkezine bak.'}</p></div>
        <button className="btn" disabled={busy} onClick={() => refresh(true)}>{busy ? 'Güncelleniyor…' : 'Şimdi güncelle'}</button>
      </div>
      {edit && <div className="banner info">Kutucukları sürükleyip bırakarak sırala. Gizlemek için ✕, geri getirmek için aşağıdaki listeyi kullan.{prefs.hidden_tiles.length > 0 && <div className="row" style={{ marginTop: 8 }}>{prefs.hidden_tiles.map((k) => <button key={k} className="btn sm" onClick={() => save({ hidden_tiles: prefs.hidden_tiles.filter((x) => x !== k) })}>+ {k.replace(/^[cm]:\/?(merkez\/)?/, '')}</button>)}</div>}</div>}
      {!companies ? <Loader /> : (
        <div className="tiles">
          {tiles.map((t) => t.key === 'add' ? (
            <Link key={t.key} to={t.to} className="tile add"><div className="plus">+</div><div className="tile-title">Yeni şirket ekle</div><div className="tile-sub">Logo, renk, alan adı, depo ve modüllerle</div></Link>
          ) : (
            <div key={t.key} role="link" tabIndex={0} aria-label={`${t.title} yönetim alanını aç`}
              className={`tile ${t.cls || ''}${drag === t.key ? ' dragging' : ''}${over === t.key && drag !== t.key ? ' drop-target' : ''}`}
              style={{ ['--tile' as any]: t.color, ['--tile2' as any]: t.color2 }}
              draggable={edit} onDragStart={() => setDrag(t.key)} onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={(e) => { if (edit) { e.preventDefault(); setOver(t.key); } }} onDrop={() => { if (drag) move(drag, t.key); setDrag(null); setOver(null); }}
              onClick={() => !edit && nav(t.to)} onKeyDown={(e) => { if (e.key === 'Enter') nav(t.to); }}>
              {t.badge > 0 && !edit && <span className="tile-badge" aria-label={`${t.badge} bildirim`}>{t.badge}</span>}
              {edit && <button className="tile-badge" style={{ background: 'var(--panel-solid)', color: 'var(--text)', border: '1px solid var(--line-2)', cursor: 'pointer' }} aria-label="Gizle" onClick={(e) => { e.stopPropagation(); save({ hidden_tiles: [...prefs.hidden_tiles, t.key] }); }}>✕</button>}
              <div className="tile-head">
                {t.logo ? <img className="tile-logo" src={t.logo} alt={`${t.title} logosu`} /> : <div className="tile-logo glyph">{t.glyph}</div>}
                <div><div className="tile-title">{t.title}</div><div className="tile-sub">{t.sub}</div></div>
              </div>
              <div className="tile-stats">{t.stats.map((s, i) => <div className="stat" key={i}><b>{s.v}</b><span>{s.l}</span></div>)}</div>
              <div className="tile-foot">
                <span className={`status-dot ${t.status}`} /> <span>{t.statusText}</span>
                <span style={{ flex: 1 }} />
                {t.pending > 0 && <span className="pill warn">{t.pending} bekleyen</span>}
                <span className="pill">Yönet →</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}
