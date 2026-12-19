// Teknoloji ve sunucu merkezi: bağlantı durumu, Render servisleri, dağıtımlar, alan adları; kritik işlemler onay ister.
import { useCallback, useEffect, useState } from 'react';
import { callHub, supabase, type Row } from '../lib/supabase';
import { Empty, Loader, Modal, StatusPill, useToast } from '../components/ui';
import { Tabs, GithubPanel } from './business';
import { date, dateTime, ago } from '../lib/format';
import { useAuth } from '../lib/auth';
import type { Company } from '../lib/data';

const SECRET_HELP: Record<string, string> = {
  swipeup: 'SWIPEUP_BRIDGE_URL ve SWIPEUP_BRIDGE_KEY (SwipeUp panelinde oluşturulan VEXORA köprü anahtarı)',
  github: 'GITHUB_TOKEN (yalnız ert545855-cloud depolarına okuma + issue yazma izinli ince ayarlı token)',
  render: 'RENDER_API_KEY (Render → Account Settings → API Keys)',
  hostinger: 'HOSTINGER_API_TOKEN (hPanel → Profil → API)',
  supabase: 'SUPABASE_MGMT_TOKEN (Supabase → Account → Access Tokens)',
  consilia: 'CONSILIA_SERVICE_ROLE_KEY (consilia projesi → Settings → API → service_role)',
  expo: 'EXPO_TOKEN (expo.dev → Access tokens)',
  assistant: 'OPENROUTER_API_KEY (asistan için; model Consilia’nın ücretsiz model listesinden seçilir)',
};

export function Connections() {
  const [cfg, setCfg] = useState<Record<string, boolean> | null>(null); const [err, setErr] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null); const [names, setNames] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    callHub('config.status').then(setCfg).catch((e) => setErr(e.message));
    Promise.all([supabase.from('integrations').select('*').order('provider'), supabase.from('companies').select('id, name')]).then(([i, c]) => { setRows(i.data || []); setNames(Object.fromEntries((c.data || []).map((x: Row) => [x.id, x.name]))); });
  }, []);
  useEffect(() => { load(); }, [load]);
  return <div className="grid">
    <div className="card pad"><h3 className="h2">Sunucu tarafı anahtarlar</h3>
      <p className="faint">Anahtarlar yalnız Supabase Edge Function Secrets’ta durur; tarayıcıya ve GitHub’a hiç gelmez. Burada yalnız tanımlı olup olmadıkları görünür.</p>
      {err ? <div className="banner bad">Entegrasyon sunucusuna ulaşılamadı: {err}</div> : !cfg ? <Loader /> :
        <div className="table-wrap"><table className="t"><tbody>{Object.entries(cfg).map(([k, ok]) => <tr key={k}><td><b>{k}</b><div className="faint">{SECRET_HELP[k]}</div></td><td>{ok ? <span className="pill ok">Tanımlı</span> : <span className="pill warn">Erişim bekliyor</span>}</td></tr>)}</tbody></table></div>}
    </div>
    <div className="card pad"><h3 className="h2">Bağlantı sağlığı</h3>
      {!rows ? <Loader /> : <div className="table-wrap"><table className="t"><thead><tr><th>Bağlantı</th><th>Şirket</th><th>Durum</th><th>Son başarılı</th><th>Son hata</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td>{r.label}</td><td>{names[r.company_id] || 'Grup'}</td><td><StatusPill status={r.status} at={r.last_checked_at} /></td><td className="faint">{r.last_ok_at ? dateTime(r.last_ok_at) : 'hiç'}</td><td className="faint" style={{ maxWidth: 320 }}>{r.last_error || '—'}</td></tr>)}
      </tbody></table></div>}
    </div>
  </div>;
}

function RenderServices({ filter }: { filter?: string[] }) {
  const toast = useToast(); const { isAdmin } = useAuth();
  const [svc, setSvc] = useState<Row[] | null>(null); const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Row | null>(null); const [deploys, setDeploys] = useState<Row[] | null>(null);
  const [ask, setAsk] = useState<{ kind: string; title: string; payload: Row } | null>(null);
  const [companyBySvc, setCompanyBySvc] = useState<Record<string, string>>({});
  useEffect(() => {
    callHub<any[]>('render.get', { kind: 'services' }).then((d) => setSvc(d.map((x) => x.service || x))).catch((e) => setErr(e.message));
    supabase.from('companies').select('id, server_ref').then(({ data }) => setCompanyBySvc(Object.fromEntries((data || []).filter((c: Row) => c.server_ref?.startsWith('render:')).map((c: Row) => [c.server_ref.slice(7), c.id]))));
  }, []);
  useEffect(() => { if (open) { setDeploys(null); callHub<any[]>('render.get', { kind: 'deploys', serviceId: open.id }).then((d) => setDeploys(d.map((x) => x.deploy || x))).catch((e) => toast(e.message, true)); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="banner warn">{err}</div>;
  if (!svc) return <Loader />;
  const list = filter ? svc.filter((s) => filter.includes(s.id)) : svc;
  const request = async () => {
    if (!ask) return;
    const { error } = await supabase.from('approvals').insert({ company_id: companyBySvc[ask.payload.serviceId] || null, kind: ask.kind, title: ask.title, payload: ask.payload });
    if (error) toast(error.message, true); else toast('Onay talebi oluşturuldu. Onaylar sayfasından onaylanıp yürütülür.');
    setAsk(null);
  };
  return <div className="card pad"><h3 className="h2">Render servisleri</h3>
    {!list.length ? <Empty title="Servis yok" /> : <div className="table-wrap"><table className="t"><thead><tr><th>Servis</th><th>Tür</th><th>Durum</th><th>Adres</th><th /></tr></thead><tbody>
      {list.map((s) => <tr key={s.id}><td><b>{s.name}</b><div className="faint">{s.repo?.replace('https://github.com/', '')} · {s.branch}</div></td><td>{s.type}</td><td><span className={`pill ${s.suspended === 'not_suspended' ? 'ok' : 'bad'}`}>{s.suspended === 'not_suspended' ? 'Çalışıyor' : 'Askıda'}</span></td>
        <td className="faint">{s.serviceDetails?.url ? <a href={s.serviceDetails.url} target="_blank" rel="noopener noreferrer">{s.serviceDetails.url.replace('https://', '')}</a> : '—'}</td>
        <td style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" onClick={() => setOpen(s)}>Dağıtımlar</button>
          {isAdmin && s.type !== 'static_site' && <button className="btn sm ghost" onClick={() => setAsk({ kind: 'render_restart', title: `${s.name} yeniden başlatılsın`, payload: { serviceId: s.id } })}>Yeniden başlat</button>}
          {isAdmin && <button className="btn sm ghost" onClick={() => setAsk({ kind: 'render_deploy', title: `${s.name} son commit ile yeniden dağıtılsın`, payload: { serviceId: s.id } })}>Dağıt</button>}</td></tr>)}
    </tbody></table></div>}
    {open && <Modal title={`${open.name}: son dağıtımlar`} onClose={() => setOpen(null)} wide>
      {!deploys ? <Loader /> : <div className="table-wrap"><table className="t"><thead><tr><th>Zaman</th><th>Durum</th><th>Commit</th><th /></tr></thead><tbody>{deploys.map((d, i) => <tr key={d.id}><td className="faint">{dateTime(d.finishedAt || d.createdAt)}</td><td><span className={`pill ${d.status === 'live' ? 'ok' : /fail|cancel/.test(d.status) ? 'bad' : ''}`}>{d.status}</span></td><td>{d.commit?.message?.split('\n')[0]?.slice(0, 90)}</td>
        <td>{isAdmin && i > 0 && d.status !== 'build_failed' && <button className="btn sm ghost" onClick={() => setAsk({ kind: 'render_rollback', title: `${open.name} şu dağıtıma geri alınsın: ${d.commit?.message?.split('\n')[0]?.slice(0, 60)}`, payload: { serviceId: open.id, deployId: d.id } })}>Geri al</button>}</td></tr>)}</tbody></table></div>}
    </Modal>}
    {ask && <Modal title="Kritik işlem: onay talebi" onClose={() => setAsk(null)}><p>{ask.title}</p><p className="muted">Bu işlem canlı sistemi etkiler. Önce onay talebi oluşur; sahip hesabı onaylayıp “Yürüt” dediğinde çalışır ve işlem kaydına düşer.</p><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setAsk(null)}>Vazgeç</button><button className="btn primary" onClick={request}>Onay talebi oluştur</button></div></Modal>}
  </div>;
}

function Domains() {
  const [d, setD] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { callHub<any>('hostinger.domains').then((x) => setD(Array.isArray(x) ? x : x?.data || [])).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="banner warn">Hostinger: {err}</div>; if (!d) return <Loader />;
  return <div className="card pad"><h3 className="h2">Alan adları ve yenileme tarihleri</h3>{!d.length ? <Empty title="Alan adı yok" /> : <div className="table-wrap"><table className="t"><thead><tr><th>Alan adı</th><th>Durum</th><th>Bitiş</th><th /></tr></thead><tbody>{d.map((x) => { const days = x.expires_at ? Math.round((new Date(x.expires_at).getTime() - Date.now()) / 86400000) : null; return <tr key={x.id || x.domain}><td>{x.domain}</td><td>{x.status}</td><td>{date(x.expires_at)}</td><td>{days != null && <span className={`pill ${days < 30 ? 'bad' : days < 60 ? 'warn' : 'ok'}`}>{days} gün</span>}</td></tr>; })}</tbody></table></div>}
    <p className="faint">SSL: swipeverse.net ve vexora-k7m9 alt alan adı Hostinger’ın otomatik Let’s Encrypt sertifikasıyla korunur; sertifika durumu hPanel’den izlenir.</p></div>;
}

export function Tech({ company }: { company?: Company }) {
  const [tab, setTab] = useState('baglanti');
  const renderIds = company?.server_ref?.startsWith('render:') ? [company.server_ref.slice(7)] : undefined;
  return <>
    <Tabs value={tab} onChange={setTab} tabs={[['baglanti', 'Bağlantılar'], ['render', 'Sunucular ve dağıtım'], ...(!company || company.kind === 'holding' ? [['alan', 'Alan adları'] as [string, string]] : []), ['github', 'GitHub'], ['saglik', 'Veritabanı sağlığı']]} />
    {tab === 'baglanti' && <Connections />}
    {tab === 'render' && (company && !renderIds && company.kind !== 'holding' ? <div className="card"><Empty title="Bu şirkete bağlı Render servisi yok" /></div> : <RenderServices filter={company?.kind === 'holding' ? undefined : renderIds} />)}
    {tab === 'alan' && <Domains />}
    {tab === 'github' && <GithubPanel repo={company?.github_repo || 'ert545855-cloud/swipeverse-site'} companyId={company?.id || ''} />}
    {tab === 'saglik' && <DbHealth />}
  </>;
}
function DbHealth() {
  const [m, setM] = useState<Row[] | null>(null); const [n, setN] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase.from('metrics_latest').select('*').eq('source', 'supabase').then(({ data }) => setM(data || []));
    supabase.from('companies').select('id, name').then(({ data }) => setN(Object.fromEntries((data || []).map((c: Row) => [c.id, c.name]))));
  }, []);
  if (!m) return <Loader />;
  if (!m.length) return <div className="card"><Empty title="Veritabanı sağlık verisi yok">SUPABASE_MGMT_TOKEN tanımlanınca Supabase projelerinin auth, db, rest, storage ve realtime sağlığı burada görünür.</Empty></div>;
  return <div className="card pad">{m.map((x) => <div key={x.company_id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{n[x.company_id]}</b><span className={`pill ${x.value ? 'ok' : 'bad'}`}>{x.value_text}</span><span className="faint">{ago(x.captured_at)}</span></div>)}</div>;
}
