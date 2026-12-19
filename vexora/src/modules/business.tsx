// Finans, İK, pazarlama, doküman ve proje modülleri. Tümü gerçek kayıtlarla çalışır; boşsa boş görünür (örnek veri yok).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Resource, type Field } from '../components/Resource';
import { supabase, type Row } from '../lib/supabase';
import { money, date, today } from '../lib/format';
import { Empty, Loader, Modal, useToast } from '../components/ui';
import { useAuth } from '../lib/auth';
import { exportExcel, exportPdf } from '../lib/export';
import type { Company } from '../lib/data';

const CUR: [string, string][] = [['TRY', 'TRY ₺'], ['USD', 'USD $'], ['EUR', 'EUR €'], ['GBP', 'GBP £']];
const cur: Field = { key: 'currency', label: 'Para birimi', type: 'select', options: CUR, list: false };

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={`tab${value === k ? ' active' : ''}`} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

// ---------------- FİNANS ----------------
export function Finance({ company }: { company: Company }) {
  const [tab, setTab] = useState('ozet');
  const cid = company.id;
  return (
    <>
      <Tabs value={tab} onChange={setTab} tabs={[['ozet', 'Özet'], ['hareket', 'Gelir ve gider'], ['hesap', 'Banka ve kasa'], ['fatura', 'Faturalar'], ['alacak', 'Borç ve alacak'], ['tekrar', 'Abonelik ve sabit giderler'], ['butce', 'Bütçe'], ['vergi', 'Vergi takvimi'], ['hedef', 'Hedefler']]} />
      {tab === 'ozet' && <FinanceSummary companies={[company]} />}
      {tab === 'hareket' && <Resource table="fin_transactions" title="Gelir ve gider" companyId={cid} order={{ column: 'occurred_on' }} defaults={{ currency: 'TRY', occurred_on: today() }} fields={[
        { key: 'occurred_on', label: 'Tarih', type: 'date', required: true },
        { key: 'kind', label: 'Tür', type: 'select', options: [['income', 'Gelir'], ['expense', 'Gider']], required: true },
        { key: 'category', label: 'Kategori', required: true, placeholder: 'ör. Sunucu, Reklam, Satış' },
        { key: 'amount', label: 'Tutar', type: 'money', required: true }, cur,
        { key: 'account_id', label: 'Hesap', type: 'ref', ref: { table: 'fin_accounts', label: 'name' } },
        { key: 'counterparty', label: 'Karşı taraf' }, { key: 'description', label: 'Açıklama', type: 'textarea', list: false },
      ]} />}
      {tab === 'hesap' && <Accounts companyId={cid} />}
      {tab === 'fatura' && <Resource table="fin_invoices" title="Faturalar" companyId={cid} order={{ column: 'issue_date' }} defaults={{ currency: 'TRY', issue_date: today(), status: 'issued' }} fields={[
        { key: 'direction', label: 'Yön', type: 'select', options: [['outgoing', 'Kesilen'], ['incoming', 'Gelen']], required: true },
        { key: 'number', label: 'No' }, { key: 'counterparty', label: 'Karşı taraf', required: true },
        { key: 'issue_date', label: 'Tarih', type: 'date', required: true }, { key: 'due_date', label: 'Vade', type: 'date' },
        { key: 'amount', label: 'Tutar', type: 'money', required: true }, { key: 'tax_amount', label: 'KDV', type: 'money' }, cur,
        { key: 'status', label: 'Durum', type: 'select', options: [['draft', 'Taslak'], ['issued', 'Kesildi / Alındı'], ['paid', 'Ödendi'], ['overdue', 'Gecikti'], ['cancelled', 'İptal']] },
        { key: 'note', label: 'Not', type: 'textarea', list: false },
      ]} />}
      {tab === 'alacak' && <Receivables companyId={cid} />}
      {tab === 'tekrar' && <Resource table="fin_recurring" title="Abonelik, sunucu, API ve sabit giderler" companyId={cid} order={{ column: 'next_due', ascending: true }} defaults={{ currency: 'TRY', cycle: 'monthly', active: true, remind_days: 3 }} emptyText="Hostinger, Render, Supabase, Apple Developer, alan adı gibi düzenli ödemeleri buraya ekle; yaklaşan ödemeler bildirime düşer." fields={[
        { key: 'name', label: 'Ad', required: true }, { key: 'vendor', label: 'Sağlayıcı' },
        { key: 'category', label: 'Kategori', type: 'select', required: true, options: [['abonelik', 'Abonelik'], ['sunucu', 'Sunucu'], ['api', 'API / yapay zekâ'], ['alan_adi', 'Alan adı'], ['reklam', 'Reklam'], ['personel', 'Personel'], ['kira', 'Kira'], ['vergi', 'Vergi'], ['diger', 'Diğer']] },
        { key: 'amount', label: 'Tutar', type: 'money', required: true }, cur,
        { key: 'cycle', label: 'Dönem', type: 'select', options: [['monthly', 'Aylık'], ['yearly', 'Yıllık'], ['once', 'Tek sefer']] },
        { key: 'next_due', label: 'Sonraki ödeme', type: 'date' }, { key: 'remind_days', label: 'Kaç gün önce hatırlat', type: 'number', list: false },
        { key: 'active', label: 'Etkin', type: 'bool' },
      ]} />}
      {tab === 'butce' && <Resource table="fin_budgets" title="Bütçe" companyId={cid} order={{ column: 'period' }} defaults={{ currency: 'TRY', period: today().slice(0, 7) }} fields={[
        { key: 'period', label: 'Dönem (YYYY-AA ya da YYYY)', required: true }, { key: 'category', label: 'Kategori', required: true }, { key: 'amount', label: 'Tutar', type: 'money', required: true }, cur,
      ]} />}
      {tab === 'vergi' && <Resource table="fin_tax_calendar" title="Vergi takvimi" companyId={cid} order={{ column: 'due_date', ascending: true }} defaults={{ currency: 'TRY', status: 'pending' }} fields={[
        { key: 'title', label: 'Beyan / ödeme', required: true, placeholder: 'ör. KDV beyannamesi' }, { key: 'due_date', label: 'Son tarih', type: 'date', required: true },
        { key: 'amount', label: 'Tutar', type: 'money' }, cur, { key: 'status', label: 'Durum', type: 'select', options: [['pending', 'Bekliyor'], ['filed', 'Beyan edildi'], ['paid', 'Ödendi']] },
      ]} />}
      {tab === 'hedef' && <Resource table="fin_goals" title="Finansal hedefler" companyId={cid} order={{ column: 'period' }} defaults={{ period: today().slice(0, 4), currency: 'TRY' }} fields={[
        { key: 'title', label: 'Hedef', required: true }, { key: 'metric', label: 'Ölçü', type: 'select', required: true, options: [['gelir', 'Gelir'], ['kar', 'Kâr'], ['gider_tavani', 'Gider tavanı'], ['kullanici', 'Kullanıcı'], ['satis', 'Satış adedi']] },
        { key: 'target', label: 'Hedef değer', type: 'number', required: true }, cur, { key: 'period', label: 'Dönem', required: true },
      ]} />}
    </>
  );
}

function Accounts({ companyId }: { companyId: string }) {
  const [bal, setBal] = useState<Record<string, number>>({});
  useEffect(() => {
    supabase.from('fin_transactions').select('account_id, kind, amount').eq('company_id', companyId).is('archived_at', null).not('account_id', 'is', null).then(({ data }) => {
      const b: Record<string, number> = {};
      for (const t of data || []) b[t.account_id] = (b[t.account_id] || 0) + (t.kind === 'income' ? 1 : -1) * Number(t.amount);
      setBal(b);
    });
  }, [companyId]);
  return <Resource table="fin_accounts" title="Banka hesapları ve kasalar" companyId={companyId} order={{ column: 'name', ascending: true }} defaults={{ currency: 'TRY', kind: 'bank' }}
    extraActions={(r) => <span className="pill" title="Açılış bakiyesi + kayıtlı hareketler">{money(Number(r.opening_balance) + (bal[r.id] || 0), r.currency)}</span>}
    fields={[
      { key: 'name', label: 'Ad', required: true }, { key: 'kind', label: 'Tür', type: 'select', options: [['bank', 'Banka'], ['cash', 'Kasa'], ['card', 'Kredi kartı'], ['virtual_pos', 'Sanal POS'], ['other', 'Diğer']] },
      { key: 'bank_name', label: 'Banka' }, { key: 'iban_last4', label: 'IBAN son 4 hane', help: 'Güvenlik için tam IBAN saklanmaz.' },
      { key: 'opening_balance', label: 'Açılış bakiyesi', type: 'money' }, cur,
    ]} />;
}

function Receivables({ companyId }: { companyId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { supabase.from('fin_invoices').select('*').eq('company_id', companyId).is('archived_at', null).in('status', ['issued', 'overdue']).order('due_date').then(({ data }) => setRows(data || [])); }, [companyId]);
  if (!rows) return <Loader />;
  const recv = rows.filter((r) => r.direction === 'outgoing'), pay = rows.filter((r) => r.direction === 'incoming');
  const sum = (a: Row[]) => Object.entries(a.reduce((m: Record<string, number>, r) => { m[r.currency] = (m[r.currency] || 0) + Number(r.amount) + Number(r.tax_amount); return m; }, {}));
  const List = ({ t, a }: { t: string; a: Row[] }) => (
    <div className="card pad"><h3 className="h2">{t}</h3>
      <div className="row" style={{ marginBottom: 10 }}>{sum(a).map(([c, v]) => <span key={c} className="pill">{money(v, c)}</span>)}{!a.length && <span className="faint">Açık kayıt yok</span>}</div>
      {a.map((r) => <div key={r.id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}><span>{r.counterparty} <span className="faint">{r.number}</span></span><span>{money(Number(r.amount) + Number(r.tax_amount), r.currency)} · <span className={r.due_date && r.due_date < today() ? 'pill bad' : 'faint'}>vade {date(r.due_date)}</span></span></div>)}
    </div>
  );
  return <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}><List t="Alacaklar (kesilen, ödenmemiş)" a={recv} /><List t="Borçlar (gelen, ödenmemiş)" a={pay} /></div>;
}

export function FinanceSummary({ companies }: { companies: Company[] }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [rec, setRec] = useState<Row[]>([]);
  const ids = companies.map((c) => c.id).join(',');
  useEffect(() => {
    const since = `${Number(today().slice(0, 4)) - 1}-01-01`;
    supabase.from('fin_monthly').select('*').in('company_id', companies.map((c) => c.id)).gte('month', since).order('month', { ascending: false }).then(({ data }) => setRows(data || []));
    supabase.from('fin_recurring').select('*').in('company_id', companies.map((c) => c.id)).is('archived_at', null).eq('active', true).order('next_due').then(({ data }) => setRec(data || []));
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = Object.fromEntries(companies.map((c) => [c.id, c.name]));
  const byMonth = useMemo(() => {
    const m: Record<string, { income: number; expense: number }> = {};
    for (const r of rows || []) { const k = `${r.month.slice(0, 7)}|${r.currency}`; m[k] = m[k] || { income: 0, expense: 0 }; m[k].income += Number(r.income || 0); m[k].expense += Number(r.expense || 0); }
    return Object.entries(m).sort((a, b) => b[0].localeCompare(a[0]));
  }, [rows]);
  const byCompany = useMemo(() => {
    const y = today().slice(0, 4); const m: Record<string, number> = {};
    for (const r of (rows || []).filter((x) => x.month.startsWith(y))) { const k = `${r.company_id}|${r.currency}`; m[k] = (m[k] || 0) + Number(r.income || 0) - Number(r.expense || 0); }
    return Object.entries(m);
  }, [rows]);
  const monthlyFixed = rec.reduce((m: Record<string, number>, r) => { const v = r.cycle === 'monthly' ? Number(r.amount) : r.cycle === 'yearly' ? Number(r.amount) / 12 : 0; m[r.currency] = (m[r.currency] || 0) + v; return m; }, {});
  if (!rows) return <Loader />;
  const exportRows = byMonth.map(([k, v]) => { const [mo, c] = k.split('|'); return { Ay: mo, 'Para birimi': c, Gelir: v.income, Gider: v.expense, Net: v.income - v.expense }; });
  return (
    <div className="grid">
      <div className="row"><span className="faint" style={{ flex: 1 }}>Tutarlar para birimine göre ayrı tutulur; kur dönüşümü yapılmaz.</span>
        <button className="btn sm" disabled={!exportRows.length} onClick={() => exportExcel('Konsolide finans', exportRows)}>Excel</button>
        <button className="btn sm" disabled={!exportRows.length} onClick={() => exportPdf('Konsolide finans raporu', exportRows, companies.map((c) => c.name).join(', '))}>PDF</button></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <div className="card pad"><h3 className="h2">Aylık gelir ve gider</h3>
          {!byMonth.length ? <Empty title="Henüz finans hareketi yok">Gelir ve gider sekmesinden ilk kaydı ekle.</Empty> : (
            <div className="table-wrap"><table className="t"><thead><tr><th>Ay</th><th className="num">Gelir</th><th className="num">Gider</th><th className="num">Net</th></tr></thead>
              <tbody>{byMonth.map(([k, v]) => { const [mo, c] = k.split('|'); return <tr key={k}><td>{mo}</td><td className="num">{money(v.income, c)}</td><td className="num">{money(v.expense, c)}</td><td className="num" style={{ color: v.income - v.expense < 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(v.income - v.expense, c)}</td></tr>; })}</tbody></table></div>)}
        </div>
        <div className="card pad"><h3 className="h2">Bu yıl marka bazında net</h3>
          {!byCompany.length ? <Empty title="Veri yok" /> : byCompany.map(([k, v]) => { const [id, c] = k.split('|'); return <div key={k} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}><span>{name[id]}</span><b style={{ color: v < 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(v, c)}</b></div>; })}
          <h3 className="h2" style={{ marginTop: 18 }}>Aylık sabit giderler</h3>
          {!Object.keys(monthlyFixed).length ? <span className="faint">Tanımlı abonelik yok</span> : Object.entries(monthlyFixed).map(([c, v]) => <span key={c} className="pill" style={{ marginRight: 6 }}>{money(v, c)} / ay</span>)}
          <h3 className="h2" style={{ marginTop: 18 }}>Yaklaşan ödemeler</h3>
          {rec.filter((r) => r.next_due).slice(0, 6).map((r) => <div key={r.id} className="row" style={{ justifyContent: 'space-between', padding: '6px 0' }}><span>{r.name} <span className="faint">{name[r.company_id]}</span></span><span className={r.next_due < today() ? 'pill bad' : 'pill'}>{date(r.next_due)} · {money(r.amount, r.currency)}</span></div>)}
        </div>
      </div>
    </div>
  );
}

// ---------------- İNSAN KAYNAKLARI ----------------
export function HR({ company }: { company: Company }) {
  const [tab, setTab] = useState('personel');
  const { isAdmin } = useAuth();
  const cid = company.id;
  const emp = { key: 'employee_id', label: 'Çalışan', type: 'ref' as const, ref: { table: 'hr_employees', label: 'full_name' }, required: true };
  return (
    <>
      <Tabs value={tab} onChange={setTab} tabs={[['personel', 'Personel'], ['departman', 'Departmanlar'], ['sema', 'Organizasyon şeması'], ...(isAdmin ? [['ucret', 'Maaş ve prim'] as [string, string]] : []), ['izin', 'İzinler'], ['vardiya', 'Vardiyalar'], ['degerlendirme', 'Performans'], ['aday', 'İşe alım']]} />
      {tab === 'personel' && <Resource table="hr_employees" title="Personel kayıtları" companyId={cid} order={{ column: 'full_name', ascending: true }} defaults={{ status: 'active', employment_type: 'full_time' }} fields={[
        { key: 'full_name', label: 'Ad soyad', required: true }, { key: 'title', label: 'Unvan' },
        { key: 'department_id', label: 'Departman', type: 'ref', ref: { table: 'hr_departments', label: 'name' } },
        { key: 'manager_id', label: 'Yöneticisi', type: 'ref', ref: { table: 'hr_employees', label: 'full_name' }, list: false },
        { key: 'email', label: 'E-posta', type: 'email' }, { key: 'phone', label: 'Telefon', list: false },
        { key: 'employment_type', label: 'Çalışma', type: 'select', options: [['full_time', 'Tam zamanlı'], ['part_time', 'Yarı zamanlı'], ['contractor', 'Sözleşmeli'], ['intern', 'Stajyer']] },
        { key: 'start_date', label: 'Başlangıç', type: 'date' }, { key: 'status', label: 'Durum', type: 'select', options: [['active', 'Aktif'], ['on_leave', 'İzinde'], ['left', 'Ayrıldı']] },
        { key: 'responsibilities', label: 'Görev ve sorumluluklar', type: 'textarea', list: false }, { key: 'goals', label: 'Hedefler', type: 'textarea', list: false },
      ]} />}
      {tab === 'departman' && <Resource table="hr_departments" title="Departmanlar" companyId={cid} order={{ column: 'name', ascending: true }} fields={[{ key: 'name', label: 'Departman', required: true }, { key: 'parent_id', label: 'Üst departman', type: 'ref', ref: { table: 'hr_departments', label: 'name' } }]} />}
      {tab === 'sema' && <OrgChart companyId={cid} />}
      {tab === 'ucret' && <Resource table="hr_compensation" title="Maaş ve prim (yalnız sahip ve yöneticiler görür)" companyId={cid} order={{ column: 'period' }} defaults={{ currency: 'TRY', kind: 'maas', period: today().slice(0, 7) }} fields={[emp,
        { key: 'kind', label: 'Tür', type: 'select', options: [['maas', 'Maaş'], ['prim', 'Prim'], ['yan_hak', 'Yan hak']] }, { key: 'amount', label: 'Tutar', type: 'money', required: true }, cur,
        { key: 'period', label: 'Dönem', required: true }, { key: 'note', label: 'Not', list: false }]} />}
      {tab === 'izin' && <Resource table="hr_leaves" title="İzin yönetimi" companyId={cid} order={{ column: 'start_date' }} defaults={{ status: 'requested', kind: 'yillik' }} fields={[emp,
        { key: 'kind', label: 'Tür', type: 'select', options: [['yillik', 'Yıllık'], ['hastalik', 'Hastalık'], ['mazeret', 'Mazeret'], ['ucretsiz', 'Ücretsiz'], ['diger', 'Diğer']] },
        { key: 'start_date', label: 'Başlangıç', type: 'date', required: true }, { key: 'end_date', label: 'Bitiş', type: 'date', required: true },
        { key: 'status', label: 'Durum', type: 'select', options: [['requested', 'Talep'], ['approved', 'Onaylandı'], ['rejected', 'Reddedildi']] }, { key: 'note', label: 'Not', list: false }]} />}
      {tab === 'vardiya' && <Resource table="hr_shifts" title="Vardiyalar" companyId={cid} order={{ column: 'starts_at' }} fields={[emp, { key: 'starts_at', label: 'Başlangıç', type: 'datetime', required: true }, { key: 'ends_at', label: 'Bitiş', type: 'datetime', required: true }, { key: 'note', label: 'Not' }]} />}
      {tab === 'degerlendirme' && <Resource table="hr_reviews" title="Performans değerlendirmeleri" companyId={cid} order={{ column: 'created_at' }} fields={[emp, { key: 'period', label: 'Dönem', required: true }, { key: 'score', label: 'Puan (1-5)', type: 'number' }, { key: 'summary', label: 'Özet', type: 'textarea' }, { key: 'goals', label: 'Sonraki hedefler', type: 'textarea', list: false }]} />}
      {tab === 'aday' && <Resource table="hr_candidates" title="İşe alım ve aday takibi" companyId={cid} order={{ column: 'created_at' }} defaults={{ stage: 'applied' }} fields={[
        { key: 'full_name', label: 'Aday', required: true }, { key: 'position', label: 'Pozisyon', required: true },
        { key: 'stage', label: 'Aşama', type: 'select', options: [['applied', 'Başvuru'], ['screening', 'Ön eleme'], ['interview', 'Mülakat'], ['offer', 'Teklif'], ['hired', 'İşe alındı'], ['rejected', 'Olumsuz']] },
        { key: 'email', label: 'E-posta', type: 'email', list: false }, { key: 'phone', label: 'Telefon', list: false }, { key: 'source', label: 'Kaynak' }, { key: 'notes', label: 'Notlar', type: 'textarea', list: false }]} />}
    </>
  );
}

function OrgChart({ companyId }: { companyId: string }) {
  const [d, setD] = useState<{ deps: Row[]; emps: Row[] } | null>(null);
  useEffect(() => { Promise.all([supabase.from('hr_departments').select('*').eq('company_id', companyId).is('archived_at', null), supabase.from('hr_employees').select('*').eq('company_id', companyId).is('archived_at', null).neq('status', 'left')]).then(([a, b]) => setD({ deps: a.data || [], emps: b.data || [] })); }, [companyId]);
  if (!d) return <Loader />;
  if (!d.emps.length) return <div className="card"><Empty title="Şema için personel ekle" /></div>;
  const node = (e: Row, depth: number): any => (
    <div key={e.id} style={{ marginLeft: depth * 22, padding: '8px 12px', borderLeft: depth ? '2px solid var(--line-2)' : 0 }}>
      <b>{e.full_name}</b> <span className="faint">{e.title}</span>
      {d.emps.filter((x) => x.manager_id === e.id).map((x) => node(x, depth + 1))}
    </div>
  );
  const roots = d.emps.filter((e) => !e.manager_id || !d.emps.find((x) => x.id === e.manager_id));
  return <div className="card pad">{d.deps.length > 0 && <div className="row" style={{ marginBottom: 12 }}>{d.deps.map((x) => <span className="pill" key={x.id}>{x.name}: {d.emps.filter((e) => e.department_id === x.id).length}</span>)}</div>}{roots.map((r) => node(r, 0))}</div>;
}

// ---------------- PAZARLAMA ----------------
export function Marketing({ company }: { company: Company }) {
  const [tab, setTab] = useState('takvim');
  const cid = company.id;
  const { isAdmin, member } = useAuth();
  const toast = useToast();
  const platforms: [string, string][] = [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['x', 'X'], ['youtube', 'YouTube'], ['facebook', 'Facebook'], ['linkedin', 'LinkedIn'], ['other', 'Diğer']];
  return (
    <>
      <div className="banner info">Mevcut doğrudan sosyal medya API bağlantıların korunur; Metricool zorunlu değildir. {company.slug === 'swipeup' && 'SwipeUp’ın kendi sosyal medya merkezi (Instagram, TikTok, X) SwipeUp sekmesindeki “Sosyal medya” bölümündedir.'}</div>
      <Tabs value={tab} onChange={setTab} tabs={[['takvim', 'İçerik takvimi'], ['hesap', 'Hesaplar'], ['kampanya', 'Reklam kampanyaları'], ['isbirligi', 'Influencer ve PR']]} />
      {tab === 'takvim' && <Resource table="mkt_content" title="İçerik ve yayın takvimi" companyId={cid} order={{ column: 'scheduled_at', ascending: true }} defaults={{ status: 'idea', platform: 'instagram' }}
        extraActions={(r, reload) => isAdmin && r.status === 'review' ? <button className="btn sm" onClick={async () => { const { error } = await supabase.from('mkt_content').update({ status: 'approved', approved_by: member!.user_id }).eq('id', r.id); if (error) toast(error.message, true); else { toast('Yayın onaylandı'); reload(); } }}>Onayla</button> : null}
        fields={[
          { key: 'scheduled_at', label: 'Yayın zamanı', type: 'datetime' }, { key: 'platform', label: 'Platform', type: 'select', options: platforms, required: true },
          { key: 'title', label: 'Başlık', required: true }, { key: 'caption', label: 'Metin', type: 'textarea', list: false },
          { key: 'status', label: 'Durum', type: 'select', options: [['idea', 'Fikir'], ['draft', 'Taslak'], ['review', 'Onay bekliyor'], ['approved', 'Onaylandı'], ['scheduled', 'Planlandı'], ['published', 'Yayında'], ['rejected', 'Reddedildi']] },
          { key: 'published_url', label: 'Yayın bağlantısı', type: 'url', list: false },
        ]} />}
      {tab === 'hesap' && <Resource table="mkt_social_accounts" title="Sosyal medya hesapları" companyId={cid} order={{ column: 'platform', ascending: true }} defaults={{ connection: 'manual' }} fields={[
        { key: 'platform', label: 'Platform', type: 'select', options: platforms, required: true }, { key: 'handle', label: 'Kullanıcı adı', required: true }, { key: 'url', label: 'Bağlantı', type: 'url' },
        { key: 'connection', label: 'Bağlantı türü', type: 'select', options: [['manual', 'Elle takip'], ['direct_api', 'Doğrudan API'], ['pending_access', 'Erişim bekliyor']] }]} />}
      {tab === 'kampanya' && <Resource table="mkt_campaigns" title="Reklam kampanyaları ve bütçeleri" companyId={cid} order={{ column: 'start_date' }} defaults={{ currency: 'TRY', status: 'planned' }} fields={[
        { key: 'name', label: 'Kampanya', required: true }, { key: 'channel', label: 'Kanal', required: true, placeholder: 'ör. Meta, Google, TikTok' }, { key: 'goal', label: 'Hedef', list: false },
        { key: 'budget', label: 'Bütçe', type: 'money' }, { key: 'spent', label: 'Harcanan', type: 'money' }, cur,
        { key: 'start_date', label: 'Başlangıç', type: 'date' }, { key: 'end_date', label: 'Bitiş', type: 'date' },
        { key: 'status', label: 'Durum', type: 'select', options: [['planned', 'Planlandı'], ['active', 'Aktif'], ['paused', 'Durduruldu'], ['finished', 'Bitti']] }]} />}
      {tab === 'isbirligi' && <Resource table="mkt_partners" title="Influencer ve PR iş birlikleri" companyId={cid} order={{ column: 'created_at' }} defaults={{ kind: 'influencer', status: 'aday', currency: 'TRY' }} fields={[
        { key: 'kind', label: 'Tür', type: 'select', options: [['influencer', 'Influencer'], ['pr', 'PR'], ['ajans', 'Ajans']] }, { key: 'name', label: 'Ad', required: true },
        { key: 'platform', label: 'Platform' }, { key: 'handle', label: 'Hesap' }, { key: 'status', label: 'Durum', type: 'select', options: [['aday', 'Aday'], ['gorusme', 'Görüşme'], ['anlasma', 'Anlaşma'], ['yayinda', 'Yayında'], ['bitti', 'Bitti']] },
        { key: 'fee', label: 'Ücret', type: 'money' }, cur, { key: 'notes', label: 'Notlar', type: 'textarea', list: false }]} />}
    </>
  );
}

// ---------------- PROJE (KANBAN) ----------------
const COLS: [string, string][] = [['backlog', 'Bekleyen'], ['todo', 'Yapılacak'], ['doing', 'Yapılıyor'], ['review', 'Test / inceleme'], ['done', 'Tamamlandı']];
const PRI: Record<string, [string, string]> = { low: ['', 'Düşük'], normal: ['', 'Normal'], high: ['warn', 'Yüksek'], urgent: ['bad', 'Acil'] };
export function Projects({ company }: { company: Company }) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [view, setView] = useState('pano');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('tasks').select('*').eq('company_id', company.id).is('archived_at', null).order('sort').order('created_at');
    if (error) toast(error.message, true); setRows(data || []);
  }, [company.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const moveTo = async (id: string, status: string) => {
    const patch: Row = { status, completed_at: status === 'done' ? new Date().toISOString() : null };
    if (status === 'done') patch.progress = 100;
    setRows((r) => r!.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    const { error } = await supabase.from('tasks').update(patch).eq('id', id);
    if (error) { toast(error.message, true); load(); }
  };
  if (!rows) return <Loader />;
  const blocked = (t: Row) => (t.depends_on || []).some((d: string) => rows.find((x) => x.id === d && x.status !== 'done'));
  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <Tabs value={view} onChange={setView} tabs={[['pano', 'Kanban'], ['takvim', 'Takvim'], ['arsiv', 'Tamamlananlar arşivi'], ['github', 'GitHub']]} />
        <span style={{ flex: 1 }} />
        <button className="btn primary sm" onClick={() => setEdit({ status: 'todo', priority: 'normal', progress: 0 })}>Görev ekle</button>
      </div>
      {view === 'pano' && (
        <div className="kanban">
          {COLS.map(([k, l]) => {
            const list = rows.filter((t) => t.status === k && !(k === 'done' && t.completed_at && Date.now() - new Date(t.completed_at).getTime() > 14 * 86400000));
            return (
              <div key={k} className="col" onDragOver={(e) => e.preventDefault()} onDrop={() => { if (dragId) moveTo(dragId, k); setDragId(null); }}>
                <h4><span>{l}</span><span>{list.length}</span></h4>
                {list.map((t) => (
                  <div key={t.id} className="kcard" draggable onDragStart={() => setDragId(t.id)} onClick={() => setEdit(t)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(t)}>
                    <b style={{ fontWeight: 600 }}>{t.title}</b>
                    <div className="row">
                      <span className={`pill ${PRI[t.priority][0]}`}>{PRI[t.priority][1]}</span>
                      {t.due_date && <span className={`pill ${t.status !== 'done' && t.due_date < today() ? 'bad' : ''}`}>{date(t.due_date)}</span>}
                      {t.assignee && <span className="pill">{t.assignee}</span>}
                      {blocked(t) && <span className="pill warn">Bağımlılık bekliyor</span>}
                      {t.needs_live_approval && <span className="pill info">Canlı onayı</span>}
                      {t.parent_id && <span className="pill">Alt görev</span>}
                    </div>
                    {t.progress > 0 && t.progress < 100 && <div style={{ height: 4, borderRadius: 4, background: 'var(--line)' }}><div style={{ width: `${t.progress}%`, height: '100%', borderRadius: 4, background: 'var(--accent)' }} /></div>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
      {view === 'takvim' && <TaskCalendar rows={rows.filter((t) => t.due_date)} onOpen={setEdit} />}
      {view === 'arsiv' && <Resource table="tasks" title="Tamamlanan işler" companyId={company.id} readOnly filter={{ status: 'done' }} order={{ column: 'completed_at' }} fields={[{ key: 'title', label: 'Görev' }, { key: 'assignee', label: 'Sorumlu' }, { key: 'completed_at', label: 'Tamamlandı', type: 'datetime' }]} />}
      {view === 'github' && <GithubPanel repo={company.github_repo} companyId={company.id} />}
      {edit && <TaskForm row={edit} all={rows} companyId={company.id} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}

function TaskCalendar({ rows, onOpen }: { rows: Row[]; onOpen: (r: Row) => void }) {
  const [base, setBase] = useState(() => today().slice(0, 7));
  const [y, m] = base.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)); const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (first.getUTCDay() + 6) % 7;
  const shift = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); setBase(t.toISOString().slice(0, 7)); };
  return (
    <div className="card pad">
      <div className="row" style={{ marginBottom: 12 }}><button className="btn sm" onClick={() => shift(-1)}>‹</button><b style={{ flex: 1, textAlign: 'center' }}>{new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first)}</b><button className="btn sm" onClick={() => shift(1)}>›</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
        {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => <div key={d} className="faint" style={{ textAlign: 'center' }}>{d}</div>)}
        {Array.from({ length: pad }).map((_, i) => <div key={'p' + i} />)}
        {Array.from({ length: days }).map((_, i) => {
          const ds = `${base}-${String(i + 1).padStart(2, '0')}`; const list = rows.filter((r) => r.due_date === ds);
          return <div key={ds} style={{ minHeight: 76, padding: 6, borderRadius: 10, border: '1px solid var(--line)', background: ds === today() ? 'var(--panel-2)' : undefined }}>
            <div className="faint">{i + 1}</div>
            {list.map((r) => <div key={r.id} onClick={() => onOpen(r)} style={{ fontSize: 12, cursor: 'pointer', padding: '2px 4px', borderRadius: 6, background: 'color-mix(in oklab, var(--accent) 20%, transparent)', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div>)}
          </div>;
        })}
      </div>
    </div>
  );
}

function TaskForm({ row, all, companyId, onClose, onSaved }: { row: Row; all: Row[]; companyId: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<Row>(row);
  const set = (k: string, x: any) => setV((o) => ({ ...o, [k]: x }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = { title: v.title, description: v.description || null, status: v.status, priority: v.priority, assignee: v.assignee || null, due_date: v.due_date || null, parent_id: v.parent_id || null, depends_on: v.depends_on || [], github_url: v.github_url || null, progress: Number(v.progress || 0), needs_live_approval: !!v.needs_live_approval, recurring: v.recurring || null };
    const q = row.id ? supabase.from('tasks').update(p).eq('id', row.id) : supabase.from('tasks').insert({ ...p, company_id: companyId });
    const { error } = await q; if (error) toast(error.message, true); else { toast('Görev kaydedildi'); onSaved(); }
  };
  const archive = async () => { const { error } = await supabase.from('tasks').update({ archived_at: new Date().toISOString() }).eq('id', row.id); if (error) toast(error.message, true); else onSaved(); };
  const others = all.filter((t) => t.id !== row.id);
  return (
    <Modal title={row.id ? 'Görevi düzenle' : 'Yeni görev'} onClose={onClose} wide>
      <form onSubmit={save}><div className="form-grid">
        <div className="field full"><label>Başlık *</label><input className="input" required maxLength={200} value={v.title || ''} onChange={(e) => set('title', e.target.value)} /></div>
        <div className="field full"><label>Açıklama</label><textarea className="input" value={v.description || ''} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="field"><label>Durum</label><select className="input" value={v.status} onChange={(e) => set('status', e.target.value)}>{COLS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label>Öncelik</label><select className="input" value={v.priority} onChange={(e) => set('priority', e.target.value)}>{Object.entries(PRI).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label>Sorumlu</label><input className="input" value={v.assignee || ''} onChange={(e) => set('assignee', e.target.value)} /></div>
        <div className="field"><label>Son tarih</label><input className="input" type="date" value={v.due_date || ''} onChange={(e) => set('due_date', e.target.value)} /></div>
        <div className="field"><label>İlerleme (%)</label><input className="input" type="number" min={0} max={100} value={v.progress ?? 0} onChange={(e) => set('progress', e.target.value)} /></div>
        <div className="field"><label>Tekrar</label><select className="input" value={v.recurring || ''} onChange={(e) => set('recurring', e.target.value)}><option value="">Yok</option><option value="daily">Günlük</option><option value="weekly">Haftalık</option></select></div>
        <div className="field"><label>Üst görev</label><select className="input" value={v.parent_id || ''} onChange={(e) => set('parent_id', e.target.value)}><option value="">—</option>{others.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <div className="field"><label>GitHub bağlantısı (issue / PR)</label><input className="input" type="url" pattern="https://github\.com/.*" value={v.github_url || ''} onChange={(e) => set('github_url', e.target.value)} /></div>
        <div className="field full"><label>Bağımlı olduğu görevler</label><select className="input" multiple style={{ height: 110 }} value={v.depends_on || []} onChange={(e) => set('depends_on', Array.from(e.target.selectedOptions).map((o) => o.value))}>{others.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <label className="row full"><input type="checkbox" checked={!!v.needs_live_approval} onChange={(e) => set('needs_live_approval', e.target.checked)} /> Canlıya almadan önce onay gerekiyor</label>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        {row.id && <button type="button" className="btn" onClick={archive}>Arşivle</button>}
        {v.github_url && <a className="btn" href={v.github_url} target="_blank" rel="noopener noreferrer">GitHub’da aç</a>}
        <span style={{ flex: 1 }} /><button type="button" className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary">Kaydet</button>
      </div></form>
    </Modal>
  );
}

export function GithubPanel({ repo, companyId }: { repo: string | null; companyId: string }) {
  const [kind, setKind] = useState('pulls'); const [data, setData] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!repo) return; setData(null); setErr(null);
    import('../lib/supabase').then(({ callHub }) => callHub('github.get', { repo, kind }).then((d: any) => setData(kind === 'runs' ? d.workflow_runs : d)).catch((e) => setErr(e.message)));
  }, [repo, kind]);
  if (!repo) return <div className="card"><Empty title="Bu şirkete GitHub deposu tanımlanmamış" /></div>;
  void companyId;
  return (
    <div className="card pad">
      <div className="row" style={{ marginBottom: 12 }}><b style={{ flex: 1 }}>{repo}</b><Tabs value={kind} onChange={setKind} tabs={[['pulls', 'Açık PR'], ['issues', 'Issue'], ['runs', 'Test / iş akışları'], ['releases', 'Sürümler'], ['commits', 'Son değişiklikler']]} /></div>
      {err ? <div className="banner warn">{err}</div> : !data ? <Loader /> : !data.length ? <Empty title="Kayıt yok" /> : (
        <div className="table-wrap"><table className="t"><tbody>{data.map((x: any) => (
          <tr key={x.id || x.sha}><td><a href={x.html_url} target="_blank" rel="noopener noreferrer">{x.title || x.name || x.tag_name || x.commit?.message?.split('\n')[0] || x.display_title}</a></td>
            <td>{x.conclusion ? <span className={`pill ${x.conclusion === 'success' ? 'ok' : 'bad'}`}>{x.conclusion}</span> : x.state ? <span className="pill">{x.state}</span> : null}</td>
            <td className="faint">{date(x.updated_at || x.published_at || x.commit?.author?.date)}</td></tr>))}</tbody></table></div>
      )}
    </div>
  );
}

// ---------------- DOKÜMAN ----------------
export function Documents({ company }: { company: Company }) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [folders, setFolders] = useState<Row[]>([]);
  const [folder, setFolder] = useState<string>('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState<{ doc: Row; list: Row[] } | null>(null);
  const [analysis, setAnalysis] = useState<{ title: string; text: string } | null>(null);
  const CATS: [string, string][] = [['sirket', 'Şirket belgesi'], ['sozlesme', 'Sözleşme'], ['fatura', 'Fatura'], ['marka', 'Marka belgesi'], ['personel', 'Personel belgesi'], ['urun', 'Ürün teknik dosyası'], ['tasarim', 'Tasarım dosyası'], ['proje', 'Proje dokümanı'], ['genel', 'Genel']];
  const load = useCallback(async () => {
    const [d, f] = await Promise.all([
      supabase.from('documents').select('*').eq('company_id', company.id).is('archived_at', null).order('updated_at', { ascending: false }),
      supabase.from('doc_folders').select('*').eq('company_id', company.id).is('archived_at', null).order('name'),
    ]);
    setRows(d.data || []); setFolders(f.data || []);
  }, [company.id]);
  useEffect(() => { load(); }, [load]);
  const upload = async (file: File, existing?: Row) => {
    if (file.size > 50 * 1024 * 1024) { toast('Dosya 50 MB’tan büyük olamaz.', true); return; }
    setBusy(true);
    const clean = file.name.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-80);
    const path = `${company.id}/${crypto.randomUUID()}-${clean}`;
    const { error: upErr } = await supabase.storage.from('vexora-docs').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (upErr) { setBusy(false); toast(upErr.message, true); return; }
    if (existing) {
      const ver = existing.version + 1;
      await supabase.from('document_versions').insert({ company_id: company.id, document_id: existing.id, version: existing.version, storage_path: existing.storage_path, size_bytes: existing.size_bytes });
      const { error } = await supabase.from('documents').update({ storage_path: path, version: ver, size_bytes: file.size, mime: file.type }).eq('id', existing.id);
      if (error) toast(error.message, true); else toast(`Sürüm ${ver} yüklendi`);
    } else {
      const { error } = await supabase.from('documents').insert({ company_id: company.id, folder_id: folder || null, title: file.name, category: cat || 'genel', storage_path: path, mime: file.type, size_bytes: file.size });
      if (error) toast(error.message, true); else toast('Belge yüklendi');
    }
    setBusy(false); load();
  };
  const open = async (path: string, download = false) => {
    // Kısa süreli (60 sn) imzalı bağlantı: dosya herkese açık değildir.
    const { data, error } = await supabase.storage.from('vexora-docs').createSignedUrl(path, 60, download ? { download: true } : undefined);
    if (error) toast(error.message, true); else window.open(data.signedUrl, '_blank', 'noopener');
  };
  const share = async (d: Row) => {
    const { data, error } = await supabase.storage.from('vexora-docs').createSignedUrl(d.storage_path, 3600);
    if (error) { toast(error.message, true); return; }
    await navigator.clipboard.writeText(data.signedUrl); toast('1 saat geçerli güvenli bağlantı kopyalandı');
    await supabase.rpc('log_event', { p_action: 'dışa_aktarım', p_detail: { belge: d.id, tur: 'paylaşım_bağlantısı_1sa' } });
  };
  const analyze = async (d: Row) => {
    if (!/^text\/|json|csv|markdown/.test(d.mime || '')) { toast('Yapay zekâ analizi şimdilik metin, CSV ve JSON dosyalarında çalışır.', true); return; }
    const { data } = await supabase.storage.from('vexora-docs').download(d.storage_path);
    const text = (await data?.text())?.slice(0, 20000) || '';
    const { data: r, error } = await supabase.functions.invoke('vexora-assistant', { body: { question: `Şu belgeyi analiz et: özet, önemli maddeler, tarihler, tutarlar, riskler.\n\nBELGE (${d.title}):\n${text}`, company: company.slug } });
    if (error) toast('Analiz yapılamadı: ' + error.message, true); else setAnalysis({ title: d.title, text: r.text });
  };
  const list = (rows || []).filter((d) => (!folder || d.folder_id === folder) && (!cat || d.category === cat) && (!q || d.title.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))));
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(200px, 240px) 1fr', alignItems: 'start' }}>
      <div className="card pad">
        <h3 className="h2">Klasörler</h3>
        <button className={`nav${!folder ? ' active' : ''}`} style={{ width: '100%', border: 0, background: 'transparent', cursor: 'pointer' }} onClick={() => setFolder('')}>Tümü</button>
        {folders.map((f) => <button key={f.id} className={`nav${folder === f.id ? ' active' : ''}`} style={{ width: '100%', border: 0, background: 'transparent', cursor: 'pointer' }} onClick={() => setFolder(f.id)}>📁 {f.name}</button>)}
        <button className="btn sm" style={{ marginTop: 10, width: '100%' }} onClick={async () => { const name = prompt('Klasör adı'); if (!name) return; const { error } = await supabase.from('doc_folders').insert({ company_id: company.id, name }); if (error) toast(error.message, true); else load(); }}>Yeni klasör</button>
      </div>
      <div className="card pad">
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input" style={{ maxWidth: 260, height: 36 }} placeholder="Belge ara…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" style={{ maxWidth: 220, height: 36 }} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Tüm kategoriler</option>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <span style={{ flex: 1 }} />
          <label className="btn primary sm" aria-disabled={busy}>{busy ? 'Yükleniyor…' : 'Belge yükle'}<input type="file" className="sr" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} /></label>
        </div>
        {!rows ? <Loader /> : !list.length ? <Empty title="Belge yok">Yüklenen belgeler yalnız yetkili hesaplara, kısa süreli imzalı bağlantıyla açılır.</Empty> : (
          <div className="table-wrap"><table className="t"><thead><tr><th>Belge</th><th>Kategori</th><th>Sürüm</th><th>Güncelleme</th><th /></tr></thead><tbody>
            {list.map((d) => <tr key={d.id}><td>{d.title}<div className="faint">{d.size_bytes ? `${(d.size_bytes / 1024).toFixed(0)} KB` : ''}</div></td>
              <td><select className="input" style={{ height: 30 }} value={d.category} onChange={async (e) => { await supabase.from('documents').update({ category: e.target.value }).eq('id', d.id); load(); }}>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td>v{d.version}</td><td className="faint">{date(d.updated_at)}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="btn sm ghost" onClick={() => open(d.storage_path)}>Aç</button>
                <label className="btn sm ghost">Yeni sürüm<input type="file" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, d); e.target.value = ''; }} /></label>
                <button className="btn sm ghost" onClick={async () => { const { data } = await supabase.from('document_versions').select('*').eq('document_id', d.id).order('version', { ascending: false }); setVersions({ doc: d, list: data || [] }); }}>Geçmiş</button>
                <button className="btn sm ghost" onClick={() => share(d)}>Paylaş</button>
                <button className="btn sm ghost" onClick={() => analyze(d)}>Analiz</button>
                <button className="btn sm ghost" onClick={async () => { await supabase.from('documents').update({ archived_at: new Date().toISOString() }).eq('id', d.id); toast('Arşivlendi'); load(); }}>Arşivle</button>
              </td></tr>)}
          </tbody></table></div>
        )}
      </div>
      {versions && <Modal title={`Sürüm geçmişi: ${versions.doc.title}`} onClose={() => setVersions(null)}>
        <div className="row" style={{ justifyContent: 'space-between', padding: '8px 0' }}><span>v{versions.doc.version} (güncel)</span><button className="btn sm" onClick={() => open(versions.doc.storage_path)}>Aç</button></div>
        {versions.list.map((v) => <div key={v.id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}><span>v{v.version} · {date(v.created_at)}</span><button className="btn sm" onClick={() => open(v.storage_path)}>Aç</button></div>)}
      </Modal>}
      {analysis && <Modal title={`Analiz: ${analysis.title}`} onClose={() => setAnalysis(null)} wide><div style={{ whiteSpace: 'pre-wrap' }}>{analysis.text}</div></Modal>}
    </div>
  );
}
