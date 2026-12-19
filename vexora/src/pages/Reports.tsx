// Raporlama merkezi: gerçek kayıtlardan anlık raporlar ve Excel/PDF dışa aktarım. Rapor verisi uydurulmaz; boşsa boş çıkar.
import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { exportExcel, exportPdf } from '../lib/export';
import { useToast } from '../components/ui';
import { dateTime, today } from '../lib/format';
import type { Company } from '../lib/data';

type Rep = { key: string; title: string; desc: string; run: (ids: string[], name: Record<string, string>) => Promise<Record<string, string | number>[]> };
const monthStart = (n = 0) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
const REPORTS: Rep[] = [
  { key: 'gunluk', title: 'Günlük yönetici özeti', desc: 'Her markanın son canlı ölçümleri, açık görevleri ve bağlantı durumu.', run: async (ids, name) => {
    const [m, t, i] = await Promise.all([supabase.from('metrics_latest').select('*').in('company_id', ids), supabase.from('tasks').select('company_id, status').in('company_id', ids).is('archived_at', null).neq('status', 'done'), supabase.from('integrations').select('company_id, status').in('company_id', ids)]);
    return ids.map((id) => ({ Marka: name[id], 'Açık görev': (t.data || []).filter((x) => x.company_id === id).length, 'Çalışan bağlantı': (i.data || []).filter((x) => x.company_id === id && x.status === 'ok').length, 'Hatalı bağlantı': (i.data || []).filter((x) => x.company_id === id && x.status === 'error').length,
      'Ölçümler': (m.data || []).filter((x) => x.company_id === id && x.value != null && x.metric !== 'series').map((x) => `${x.metric}: ${x.value}`).slice(0, 12).join(' · ') || 'veri yok', 'Son ölçüm': (m.data || []).filter((x) => x.company_id === id).map((x) => x.captured_at).sort().pop() ? dateTime((m.data || []).filter((x) => x.company_id === id).map((x) => x.captured_at).sort().pop()) : '—' }));
  } },
  { key: 'haftalik', title: 'Haftalık şirket raporu', desc: 'Son 7 günde tamamlanan ve açılan görevler, gelir ve gider.', run: async (ids, name) => {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const [done, open, fin] = await Promise.all([supabase.from('tasks').select('company_id').in('company_id', ids).gte('completed_at', since), supabase.from('tasks').select('company_id').in('company_id', ids).gte('created_at', since), supabase.from('fin_transactions').select('company_id, kind, amount, currency').in('company_id', ids).gte('occurred_on', since.slice(0, 10)).is('archived_at', null)]);
    return ids.map((id) => { const f = (fin.data || []).filter((x) => x.company_id === id); const cur = [...new Set(f.map((x) => x.currency))];
      return { Marka: name[id], 'Tamamlanan görev': (done.data || []).filter((x) => x.company_id === id).length, 'Yeni görev': (open.data || []).filter((x) => x.company_id === id).length,
        Gelir: cur.map((c) => `${f.filter((x) => x.currency === c && x.kind === 'income').reduce((a, x) => a + Number(x.amount), 0)} ${c}`).join(', ') || '0', Gider: cur.map((c) => `${f.filter((x) => x.currency === c && x.kind === 'expense').reduce((a, x) => a + Number(x.amount), 0)} ${c}`).join(', ') || '0' }; });
  } },
  { key: 'aylik', title: 'Aylık finans raporu', desc: 'Son 12 ay, marka ve para birimine göre gelir, gider ve net.', run: async (ids, name) => {
    const { data } = await supabase.from('fin_monthly').select('*').in('company_id', ids).gte('month', monthStart(11)).order('month', { ascending: false });
    return (data || []).map((r) => ({ Ay: r.month.slice(0, 7), Marka: name[r.company_id], 'Para birimi': r.currency, Gelir: Number(r.income || 0), Gider: Number(r.expense || 0), Net: Number(r.income || 0) - Number(r.expense || 0) }));
  } },
  { key: 'odemeler', title: 'Yaklaşan ödemeler', desc: 'Abonelik, sunucu, API, alan adı ve vergi son tarihleri (60 gün).', run: async (ids, name) => {
    const until = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const [r, t] = await Promise.all([supabase.from('fin_recurring').select('*').in('company_id', ids).eq('active', true).is('archived_at', null).lte('next_due', until).order('next_due'), supabase.from('fin_tax_calendar').select('*').in('company_id', ids).eq('status', 'pending').is('archived_at', null).lte('due_date', until).order('due_date')]);
    return [...(r.data || []).map((x) => ({ Tarih: x.next_due, Marka: name[x.company_id], Kalem: x.name, Tür: x.category, Tutar: Number(x.amount), 'Para birimi': x.currency })), ...(t.data || []).map((x) => ({ Tarih: x.due_date, Marka: name[x.company_id], Kalem: x.title, Tür: 'vergi', Tutar: Number(x.amount || 0), 'Para birimi': x.currency }))].sort((a, b) => String(a.Tarih).localeCompare(String(b.Tarih)));
  } },
  { key: 'gorev', title: 'Bekleyen görevler', desc: 'Tüm markalarda açık görevler, öncelik ve son tarih.', run: async (ids, name) => {
    const { data } = await supabase.from('tasks').select('*').in('company_id', ids).is('archived_at', null).neq('status', 'done').order('due_date');
    return (data || []).map((t) => ({ Marka: name[t.company_id], Görev: t.title, Durum: t.status, Öncelik: t.priority, Sorumlu: t.assignee || '', 'Son tarih': t.due_date || '', Gecikmiş: t.due_date && t.due_date < today() ? 'Evet' : '' }));
  } },
  { key: 'hedef', title: 'Hedefler ve kullanıcı kazanımı', desc: 'Tanımlı finans/kullanıcı hedefleri ve son canlı kullanıcı sayıları.', run: async (ids, name) => {
    const [g, m] = await Promise.all([supabase.from('fin_goals').select('*').in('company_id', ids).is('archived_at', null), supabase.from('metrics_latest').select('*').in('company_id', ids).in('metric', ['users', 'new7', 'newToday'])]);
    return [...(g.data || []).map((x) => ({ Marka: name[x.company_id], Hedef: x.title, Ölçü: x.metric, Değer: Number(x.target), Dönem: x.period })), ...(m.data || []).map((x) => ({ Marka: name[x.company_id], Hedef: 'Canlı ölçüm', Ölçü: x.metric, Değer: Number(x.value), Dönem: dateTime(x.captured_at) }))];
  } },
];

export default function Reports({ companies }: { companies: Company[] }) {
  const toast = useToast(); const [sel, setSel] = useState<string[]>([]); const [busy, setBusy] = useState('');
  const ids = sel.length ? sel : companies.map((c) => c.id);
  const name = Object.fromEntries(companies.map((c) => [c.id, c.name]));
  const go = async (r: Rep, kind: 'xlsx' | 'pdf') => {
    setBusy(r.key + kind);
    try { const rows = await r.run(ids, name); if (!rows.length) { toast('Bu rapor için henüz veri yok.', true); return; } if (kind === 'xlsx') await exportExcel(r.title, rows); else await exportPdf(r.title, rows, ids.map((i) => name[i]).join(', ')); await supabase.rpc('log_event', { p_action: 'dışa_aktarım', p_detail: { rapor: r.key, bicim: kind } }); }
    catch (e) { toast((e as Error).message, true); } finally { setBusy(''); }
  };
  return <div className="grid">
    <div className="card pad"><b>Markalar</b><div className="row" style={{ marginTop: 8 }}>{companies.map((c) => <label key={c.id} className="pill"><input type="checkbox" checked={sel.includes(c.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} /> {c.name}</label>)}<span className="faint">Seçilmezse tümü.</span></div></div>
    <div className="tiles">{REPORTS.map((r) => <div key={r.key} className="card pad"><h3 className="h2">{r.title}</h3><p className="muted">{r.desc}</p><div className="row"><button className="btn sm" disabled={!!busy} onClick={() => go(r, 'xlsx')}>{busy === r.key + 'xlsx' ? 'Hazırlanıyor…' : 'Excel'}</button><button className="btn sm" disabled={!!busy} onClick={() => go(r, 'pdf')}>{busy === r.key + 'pdf' ? 'Hazırlanıyor…' : 'PDF'}</button></div></div>)}</div>
  </div>;
}
