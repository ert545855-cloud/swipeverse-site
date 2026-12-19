// Marka modülleri: SwipeUp (mevcut panel API'si köprüyle), Club Empire, PANAMA (kuruluş modu), Consilia.
import { useCallback, useEffect, useState } from 'react';
import { callHub, supabase, type Row } from '../lib/supabase';
import { Resource } from '../components/Resource';
import { Confirm, Empty, Loader, Modal, useToast } from '../components/ui';
import { Tabs, GithubPanel } from './business';
import { num, money, date, dateTime, today } from '../lib/format';
import { useAuth } from '../lib/auth';
import type { Company } from '../lib/data';

function useHub<T = any>(action: string, params: Record<string, unknown>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(() => { setErr(null); callHub<T>(action, params).then(setData).catch((e) => { setErr(e.message); setData(null); }); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  return { data, err, reload };
}
const Pending = ({ msg }: { msg: string }) => <div className="banner warn"><div><b>Bağlantı kurulamadı.</b> {msg}<div className="faint">Kurulum adımları: Teknoloji merkezi → Bağlantılar.</div></div></div>;

async function requestApproval(companyId: string, kind: string, title: string, payload: Row) {
  const { error } = await supabase.from('approvals').insert({ company_id: companyId, kind, title, payload });
  if (error) throw new Error(error.message);
}

// ================= SWIPEUP =================
const SU_SECTIONS: [string, string][] = [
  ['overview', 'Genel bakış'], ['users', 'Kullanıcılar'], ['verifications', 'SwipeCheck doğrulama'], ['reports', 'Şikayetler'], ['appeals', 'İtirazlar'],
  ['flags', 'Moderasyon'], ['content', 'Reels, hikâye ve gönderiler'], ['orders', 'Abonelik ve ödemeler'], ['iap', 'Mağaza içi satın alma'], ['economy', 'Jeton ve ekonomi'],
  ['market', 'Store'], ['payouts', 'Kazanç ödemeleri'], ['influencer', 'Influencer'], ['fal', 'Falcı Teyze ve tarot'], ['quests', 'Görevler ve hediye çarkı'],
  ['event', 'Etkinlikler ve temalar'], ['announcements', 'Bildirimler'], ['socialmedia', 'Sosyal medya (Instagram, TikTok, X)'], ['growth', 'Kullanıcı kazanımı'],
  ['asc', 'App Store'], ['workplan', 'İş planı'], ['sunucu', 'Sunucu'], ['errors', 'Hata kayıtları'], ['support', 'Destek'], ['audit', 'SwipeUp işlem kaydı'],
];
export function SwipeUp({ company }: { company: Company }) {
  const [sec, setSec] = useState('overview');
  return (
    <>
      <div className="banner info">Bu bölüm SwipeUp’ın mevcut yönetim panelini sunucudan sunucuya güvenli köprüyle kullanır. Yaptığın işlemler gerçek SwipeUp sistemine yansır ve SwipeUp’ın kendi işlem kaydına “VEXORA” adıyla düşer. Mevcut otomasyonlar SwipeUp’ta çalışmaya devam eder; VEXORA ikinci bir kopyasını çalıştırmaz.</div>
      <div className="tabs">{SU_SECTIONS.map(([k, l]) => <button key={k} className={`tab${sec === k ? ' active' : ''}`} onClick={() => setSec(k)}>{l}</button>)}</div>
      {sec === 'overview' ? <SuOverview /> : sec === 'users' ? <SuUsers /> : <SuGeneric key={sec} path={sec} company={company} />}
    </>
  );
}
function SuOverview() {
  const { data, err } = useHub<any>('swipeup.get', { path: 'overview' }, []);
  if (err) return <Pending msg={err} />; if (!data) return <Loader />;
  const k: [string, string][] = [['users', 'Toplam kullanıcı'], ['newToday', 'Bugün yeni'], ['new7', 'Son 7 gün yeni'], ['online', 'Çevrim içi'], ['active24', 'Son 24 saatte aktif'], ['messagesToday', 'Bugün mesaj'],
    ['posts', 'Gönderi'], ['stories', 'Aktif hikâye'], ['plusUsers', 'S+ üye'], ['verifiedUsers', 'Doğrulanmış'], ['reportsOpen', 'Açık şikayet'], ['appealsOpen', 'Açık itiraz'],
    ['verifyOpen', 'Bekleyen SwipeCheck'], ['flagsOpen', 'Moderasyon kuyruğu'], ['ordersOpen', 'Bekleyen sipariş'], ['payoutsOpen', 'Bekleyen ödeme'], ['falPending', 'Bekleyen fal'], ['supportOpen', 'Destek talebi'], ['errorsOpen', 'Açık hata'], ['banned', 'Yasaklı / askıda']];
  return (
    <div className="grid">
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>{k.filter(([x]) => data[x] != null).map(([x, l]) => <div className="stat card" key={x} style={{ padding: 14 }}><b style={{ fontSize: 24 }}>{num(data[x])}</b><span>{l}</span></div>)}</div>
      <div className="card pad"><h3 className="h2">Bu ay (SwipeUp muhasebe kaydı)</h3><div className="row"><span className="pill ok">Gelir {money(data.income)}</span><span className="pill bad">Gider {money(data.expense)}</span><span className="pill">Depolama: {data.store} · Medya {data.mediaMB} MB</span>{data.maintenance ? <span className="pill warn">Bakım modu açık</span> : null}</div></div>
      {data.series && <div className="card pad"><h3 className="h2">Son 14 gün</h3><div className="table-wrap"><table className="t"><thead><tr><th>Gün</th><th className="num">Yeni kullanıcı</th><th className="num">Mesaj</th><th className="num">Eşleşme</th></tr></thead><tbody>{data.series.users.map((u: any, i: number) => <tr key={u.day}><td>{u.day}</td><td className="num">{u.n}</td><td className="num">{data.series.messages[i]?.n}</td><td className="num">{data.series.matches[i]?.n}</td></tr>)}</tbody></table></div></div>}
    </div>
  );
}
function SuUsers() {
  const toast = useToast();
  const [q, setQ] = useState(''); const [query, setQuery] = useState('');
  const { data, err, reload } = useHub<any>('swipeup.get', { path: 'users', query: query ? { q: query } : undefined }, [query]);
  const [act, setAct] = useState<{ u: Row; kind: 'ban' | 'unban' | 'warn' } | null>(null);
  const [reason, setReason] = useState('');
  if (err) return <Pending msg={err} />;
  const list: Row[] = Array.isArray(data) ? data : data?.items || data?.users || [];
  return (
    <div className="card pad">
      <form className="row" style={{ marginBottom: 12 }} onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><input className="input" style={{ maxWidth: 320, height: 36 }} placeholder="Kullanıcı adı, e-posta…" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn sm">Ara</button></form>
      {!data ? <Loader /> : !list.length ? <Empty title="Kullanıcı bulunamadı" /> : (
        <div className="table-wrap"><table className="t"><thead><tr><th>Kullanıcı</th><th>Durum</th><th>Şehir</th><th className="num">Jeton</th><th>S+</th><th className="num">Şikayet</th><th /></tr></thead><tbody>
          {list.slice(0, 200).map((u) => <tr key={u.id}><td><b>@{u.username}</b> <span className="faint">{u.name}</span></td><td><span className={`pill ${u.status === 'active' ? 'ok' : 'bad'}`}>{u.status}</span></td><td>{u.city || '—'}</td><td className="num">{num(u.coins)}</td><td>{u.plusUntil && u.plusUntil > Date.now() ? 'Evet' : '—'}</td><td className="num">{u.reports || 0}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{u.status === 'active' ? <><button className="btn sm ghost" onClick={() => setAct({ u, kind: 'warn' })}>Uyar</button><button className="btn sm ghost danger" onClick={() => setAct({ u, kind: 'ban' })}>Yasakla</button></> : <button className="btn sm ghost" onClick={() => setAct({ u, kind: 'unban' })}>Yasağı kaldır</button>}</td></tr>)}
        </tbody></table></div>
      )}
      {act && <Modal title={`@${act.u.username}: ${act.kind === 'ban' ? 'yasakla' : act.kind === 'warn' ? 'uyar' : 'yasağı kaldır'}`} onClose={() => setAct(null)}>
        <p className="muted">Bu işlem gerçek SwipeUp hesabına uygulanır ve SwipeUp işlem kaydına düşer.</p>
        {act.kind !== 'unban' && <div className="field"><label>Gerekçe</label><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} required /></div>}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button className="btn" onClick={() => setAct(null)}>Vazgeç</button>
          <button className={`btn ${act.kind === 'ban' ? 'danger' : 'primary'}`} onClick={async () => {
            try { await callHub('swipeup.action', { path: `users/${act.u.id}/${act.kind}`, body: act.kind === 'unban' ? {} : act.kind === 'warn' ? { text: reason } : { reason } }); toast('SwipeUp’a uygulandı'); setAct(null); setReason(''); reload(); } catch (e) { toast((e as Error).message, true); }
          }}>Uygula</button></div>
      </Modal>}
    </div>
  );
}
// Diğer bölümler: SwipeUp'ın döndürdüğü kayıtları tablo olarak gösterir; kritik işlemler onay talebine dönüşür.
function SuGeneric({ path, company }: { path: string; company: Company }) {
  const toast = useToast();
  const { data, err, reload } = useHub<any>('swipeup.get', { path }, [path]);
  const [ann, setAnn] = useState(false);
  if (err) return <Pending msg={err} />; if (!data) return <Loader />;
  const list: Row[] | null = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : Array.isArray(data?.list) ? data.list : null;
  const cols = list?.length ? Object.keys(list[0]).filter((k) => !['passHash', 'token', 'secret'].includes(k) && typeof list[0][k] !== 'object').slice(0, 7) : [];
  const fmt = (k: string, v: any) => v == null ? '—' : typeof v === 'number' && v > 1e12 ? dateTime(new Date(v).toISOString()) : typeof v === 'boolean' ? (v ? 'Evet' : 'Hayır') : String(v).slice(0, 120);
  const decide = async (r: Row, body: Row) => { try { await callHub('swipeup.action', { path: `${path}/${r.id}`, body }); toast('SwipeUp’a uygulandı'); reload(); } catch (e) { toast((e as Error).message, true); } };
  return (
    <div className="card pad">
      <div className="row" style={{ marginBottom: 12 }}><b style={{ flex: 1 }}>{SU_SECTIONS.find((s) => s[0] === path)?.[1]}</b>
        {path === 'announcements' && <button className="btn sm primary" onClick={() => setAnn(true)}>Bildirim gönder (onaylı)</button>}
        {path === 'content' && <span className="faint">İçerik silme yalnız onay talebiyle yapılır.</span>}
        <button className="btn sm" onClick={reload}>Yenile</button></div>
      {list ? (!list.length ? <Empty title="Kayıt yok" /> : (
        <div className="table-wrap"><table className="t"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}<th /></tr></thead><tbody>
          {list.slice(0, 200).map((r, i) => <tr key={r.id || i}>{cols.map((c) => <td key={c}>{fmt(c, r[c])}</td>)}<td style={{ whiteSpace: 'nowrap' }}>
            {(path === 'reports' || path === 'appeals') && r.status === 'open' && <><button className="btn sm ghost" onClick={() => decide(r, path === 'reports' ? { action: 'dismiss' } : { accept: false })}>Reddet</button><button className="btn sm ghost" onClick={() => decide(r, path === 'reports' ? { action: 'warn' } : { accept: true })}>{path === 'reports' ? 'Uyar' : 'Kabul et'}</button></>}
            {path === 'verifications' && r.status === 'pending' && <><button className="btn sm ghost" onClick={() => decide(r, { approve: true })}>Onayla</button><button className="btn sm ghost" onClick={() => decide(r, { approve: false })}>Reddet</button></>}
            {path === 'content' && r.id && <button className="btn sm ghost danger" onClick={async () => { try { await requestApproval(company.id, 'swipeup_content_delete', `SwipeUp içeriğini sil: ${r.id}`, { contentId: r.id }); toast('Onay talebi oluşturuldu'); } catch (e) { toast((e as Error).message, true); } }}>Silme onayı iste</button>}
          </td></tr>)}
        </tbody></table></div>
      )) : <pre className="code" style={{ maxHeight: 520, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{JSON.stringify(data, null, 2).slice(0, 20000)}</pre>}
      {ann && <AnnouncementForm company={company} onClose={() => setAnn(false)} />}
    </div>
  );
}
function AnnouncementForm({ company, onClose }: { company: Company; onClose: () => void }) {
  const toast = useToast(); const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  return <Modal title="Bildirim gönderme talebi" onClose={onClose}>
    <p className="muted">Bildirim tüm SwipeUp kullanıcılarına gidebileceği için önce onay talebi oluşur; sahip onayladıktan sonra Onaylar sayfasından gönderilir.</p>
    <div className="field"><label>Başlık</label><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
    <div className="field" style={{ marginTop: 10 }}><label>Metin</label><textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} /></div>
    <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" disabled={!title || !body} onClick={async () => { try { await requestApproval(company.id, 'swipeup_announcement', `SwipeUp bildirimi: ${title}`, { body: { title, text: body } }); toast('Onay talebi oluşturuldu'); onClose(); } catch (e) { toast((e as Error).message, true); } }}>Onaya gönder</button></div>
  </Modal>;
}

// ================= CLUB EMPIRE =================
export function ClubEmpire({ company }: { company: Company }) {
  const [tab, setTab] = useState('durum');
  return (
    <>
      <Tabs value={tab} onChange={setTab} tabs={[['durum', 'Oyun durumu'], ['surum', 'APK ve sürümler'], ['yol', 'Yönetilebilir sistemler'], ['github', 'Geliştirme']]} />
      {tab === 'durum' && <div className="grid">
        <div className="banner warn"><div><b>Sunucu tarafı henüz yayında değil.</b> Club Empire şu an istemcide çalışıyor (kayıtlar oyuncunun cihazında). Depodaki <code>online/api</code> (Render için hazırlanmış) ve <code>online/supabase</code> çevrim içi altyapısı yayına alınmadığı için oyuncu, kulüp, transfer, fikstür ve ekonomi verisi sunucudan okunamıyor. Bu veriler uydurulmaz; API yayına alınınca bu sekme canlı veriye bağlanır.</div></div>
        <div className="card pad"><h3 className="h2">Bu ekrandan bugün yapılabilenler</h3><ul className="muted"><li>Sürüm, APK ve iş akışı (test) durumunu GitHub’dan izleme</li><li>Geliştirme görevlerini ve hataları Proje sekmesinden yönetme, GitHub issue açma</li><li>Oyun içi değişikliklerin “sunucudan” mı “yeni APK ile” mi yayınlanacağını aşağıdaki listede görme</li></ul></div>
      </div>}
      {tab === 'surum' && <GithubPanel repo={company.github_repo} companyId={company.id} />}
      {tab === 'yol' && <GameSystems />}
      {tab === 'github' && <GithubPanel repo={company.github_repo} companyId={company.id} />}
    </>
  );
}
function GameSystems() {
  // Her sistemin değişikliğinin nasıl yayınlanacağı (depodaki mimariye göre): sunucu = yeni APK gerekmez, apk = istemci kodu değişir.
  const rows: [string, 'sunucu' | 'apk' | 'ikisi'][] = [
    ['Oyuncular ve kullanıcılar', 'sunucu'], ['Futbolcu oluşturma ve düzenleme', 'sunucu'], ['Futbolcu görselleri', 'ikisi'], ['Kulüpler ve logolar', 'ikisi'], ['Teknik direktörler', 'sunucu'],
    ['Ligler ve turnuvalar', 'sunucu'], ['Transfer pazarı', 'sunucu'], ['Sözleşmeler', 'sunucu'], ['Maç motoru (src/football/match.js)', 'apk'], ['Fikstürler', 'sunucu'], ['Stadyumlar', 'ikisi'],
    ['Antrenman tesisleri', 'sunucu'], ['Altyapı akademileri', 'sunucu'], ['Sponsorluklar', 'sunucu'], ['Şirketler ve yatırımlar', 'sunucu'], ['Oyun içi para birimleri', 'sunucu'], ['Ekonomi ve fiyat dengesi (TUNE)', 'ikisi'],
    ['Paket açılımları', 'sunucu'], ['Ödüller', 'sunucu'], ['Günlük görevler', 'sunucu'], ['Sezon yönetimi', 'sunucu'], ['Etkinlikler', 'sunucu'], ['Hile ve güvenlik kontrolü', 'sunucu'],
    ['Oyuncu şikayetleri', 'sunucu'], ['APK ve sürüm yönetimi', 'apk'], ['Güncelleme dağıtımı', 'apk'], ['Grafik ve animasyon varlıkları', 'apk'], ['Sunucu performansı', 'sunucu'],
  ];
  const L = { sunucu: ['ok', 'Sunucudan (APK gerekmez)'], apk: ['warn', 'Yeni APK gerekir'], ikisi: ['info', 'Veri sunucudan, yeni görsel/kod için APK'] } as const;
  return <div className="card pad"><h3 className="h2">Yönetilebilir sistemler ve yayın yolu</h3><p className="faint">“Sunucudan” işaretliler çevrim içi API yayına alındığında panelden anında değiştirilebilir. Şu an hepsi API yayını bekliyor.</p>
    <div className="table-wrap"><table className="t"><thead><tr><th>Sistem</th><th>Değişiklik nasıl yayınlanır</th><th>Durum</th></tr></thead><tbody>{rows.map(([n, k]) => <tr key={n}><td>{n}</td><td><span className={`pill ${L[k][0]}`}>{L[k][1]}</span></td><td className="faint">API bekliyor</td></tr>)}</tbody></table></div></div>;
}

// ================= PANAMA =================
export function Panama({ company }: { company: Company }) {
  const [tab, setTab] = useState('kurulus');
  const cid = company.id;
  return (
    <>
      <div className="banner" style={{ borderColor: 'rgba(201,165,90,.35)', background: 'rgba(201,165,90,.07)' }}><div><b>Kuruluş ve hazırlık modu.</b> PANAMA’da henüz satış ve müşteri verisi yok; ekranlar yalnız senin girdiğin gerçek kayıtları gösterir. İlk gerçek sipariş geldiğinde satış raporları kendiliğinden dolar.</div></div>
      <Tabs value={tab} onChange={setTab} tabs={[['kurulus', 'Şirket kuruluşu'], ['koleksiyon', 'Koleksiyonlar'], ['urun', 'Ürünler ve SKU'], ['tedarik', 'Tedarikçi ve atölyeler'], ['numune', 'Numuneler'], ['uretim', 'Üretim'], ['malzeme', 'Hammadde'], ['stok', 'Stok ve depo'], ['eticaret', 'E-ticaret'], ['finans', 'PANAMA finans']]} />
      {tab === 'kurulus' && <Resource table="pan_setup_steps" title="Kuruluş görevleri" companyId={cid} order={{ column: 'sort', ascending: true }} defaults={{ status: 'todo', currency: 'TRY' }} fields={[
        { key: 'area', label: 'Alan', required: true }, { key: 'title', label: 'Görev', required: true },
        { key: 'status', label: 'Durum', type: 'select', options: [['todo', 'Yapılacak'], ['doing', 'Yapılıyor'], ['waiting', 'Bekliyor'], ['done', 'Tamam']] },
        { key: 'due_date', label: 'Hedef tarih', type: 'date' }, { key: 'budget', label: 'Bütçe', type: 'money' }, { key: 'currency', label: 'Para birimi', list: false }, { key: 'notes', label: 'Notlar', type: 'textarea', list: false }, { key: 'sort', label: 'Sıra', type: 'number', list: false }]} />}
      {tab === 'koleksiyon' && <Resource table="pan_collections" title="Koleksiyonlar ve lansman takvimi" companyId={cid} order={{ column: 'launch_date', ascending: true }} defaults={{ status: 'fikir', gender: 'unisex' }} fields={[
        { key: 'name', label: 'Koleksiyon', required: true }, { key: 'season', label: 'Sezon', placeholder: 'ör. İlkbahar-Yaz 2027' },
        { key: 'gender', label: 'Hedef', type: 'select', options: [['kadin', 'Kadın'], ['erkek', 'Erkek'], ['unisex', 'Unisex']] }, { key: 'launch_date', label: 'Lansman', type: 'date' },
        { key: 'status', label: 'Durum', type: 'select', options: [['fikir', 'Fikir'], ['tasarim', 'Tasarım'], ['numune', 'Numune'], ['uretim', 'Üretim'], ['lansman', 'Lansman'], ['satista', 'Satışta'], ['arsiv', 'Arşiv']] }, { key: 'notes', label: 'Notlar', type: 'textarea', list: false }]} />}
      {tab === 'urun' && <PanamaProducts company={company} />}
      {tab === 'tedarik' && <Resource table="pan_suppliers" title="Tedarikçi, üretici ve atölyeler" companyId={cid} order={{ column: 'name', ascending: true }} defaults={{ status: 'arastirma' }} fields={[
        { key: 'name', label: 'Firma', required: true }, { key: 'kind', label: 'Tür', type: 'select', required: true, options: [['kumas', 'Kumaş'], ['atolye', 'Atölye'], ['uretici', 'Üretici'], ['aksesuar', 'Aksesuar'], ['etiket_ambalaj', 'Etiket / ambalaj'], ['lojistik', 'Lojistik'], ['diger', 'Diğer']] },
        { key: 'city', label: 'Şehir' }, { key: 'contact', label: 'Yetkili', list: false }, { key: 'phone', label: 'Telefon', list: false }, { key: 'email', label: 'E-posta', type: 'email', list: false },
        { key: 'rating', label: 'Puan (1-5)', type: 'number' }, { key: 'status', label: 'Aşama', type: 'select', options: [['arastirma', 'Araştırma'], ['gorusme', 'Görüşme'], ['numune', 'Numune'], ['anlasma', 'Anlaşma'], ['pasif', 'Pasif']] }, { key: 'notes', label: 'Notlar', type: 'textarea', list: false }]} />}
      {tab === 'numune' && <Resource table="pan_samples" title="Numune takibi" companyId={cid} order={{ column: 'requested_on' }} defaults={{ status: 'istendi', requested_on: today() }} fields={[
        { key: 'product_id', label: 'Ürün', type: 'ref', ref: { table: 'pan_products', label: 'name' }, required: true }, { key: 'supplier_id', label: 'Tedarikçi', type: 'ref', ref: { table: 'pan_suppliers', label: 'name' } },
        { key: 'requested_on', label: 'İstendi', type: 'date' }, { key: 'received_on', label: 'Geldi', type: 'date' },
        { key: 'status', label: 'Durum', type: 'select', options: [['istendi', 'İstendi'], ['yolda', 'Yolda'], ['geldi', 'Geldi'], ['revize', 'Revize'], ['onaylandi', 'Onaylandı'], ['reddedildi', 'Reddedildi']] }, { key: 'notes', label: 'Notlar', type: 'textarea', list: false }]} />}
      {tab === 'uretim' && <Resource table="pan_production_orders" title="Üretim siparişleri, aşamalar ve kalite kontrol" companyId={cid} order={{ column: 'due_date', ascending: true }} defaults={{ stage: 'planlandi', currency: 'TRY' }} fields={[
        { key: 'product_id', label: 'Ürün', type: 'ref', ref: { table: 'pan_products', label: 'name' }, required: true }, { key: 'supplier_id', label: 'Atölye', type: 'ref', ref: { table: 'pan_suppliers', label: 'name' } },
        { key: 'quantity', label: 'Adet', type: 'number', required: true }, { key: 'unit_cost', label: 'Birim maliyet', type: 'money' }, { key: 'currency', label: 'Para birimi', list: false },
        { key: 'stage', label: 'Aşama', type: 'select', options: [['planlandi', 'Planlandı'], ['kesim', 'Kesim'], ['dikim', 'Dikim'], ['utu_paket', 'Ütü / paket'], ['kalite_kontrol', 'Kalite kontrol'], ['tamamlandi', 'Tamamlandı'], ['iptal', 'İptal']] },
        { key: 'due_date', label: 'Termin', type: 'date' }, { key: 'defect_qty', label: 'Fire / kusurlu', type: 'number' }, { key: 'qc_notes', label: 'Kalite notları', type: 'textarea', list: false }]} />}
      {tab === 'malzeme' && <Resource table="pan_materials" title="Hammadde ve kumaş maliyetleri" companyId={cid} order={{ column: 'name', ascending: true }} defaults={{ unit: 'metre', currency: 'TRY' }} fields={[
        { key: 'name', label: 'Malzeme', required: true }, { key: 'supplier_id', label: 'Tedarikçi', type: 'ref', ref: { table: 'pan_suppliers', label: 'name' } },
        { key: 'unit', label: 'Birim' }, { key: 'unit_cost', label: 'Birim maliyet', type: 'money' }, { key: 'currency', label: 'Para birimi', list: false }, { key: 'stock_qty', label: 'Eldeki miktar', type: 'number' }]} />}
      {tab === 'stok' && <PanamaStock company={company} />}
      {tab === 'eticaret' && <PanamaCommerce company={company} />}
      {tab === 'finans' && <PanamaFinance company={company} />}
    </>
  );
}

// EAN-13 kontrol hanesi; "2" ile başlayan aralık mağaza içi kullanım içindir (resmi GS1 öneki alınınca değiştirilebilir).
export function ean13(base12: string) { const d = base12.split('').map(Number); const s = d.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0); return base12 + ((10 - (s % 10)) % 10); }
function PanamaProducts({ company }: { company: Company }) {
  const toast = useToast();
  const [variantsOf, setVariantsOf] = useState<Row | null>(null);
  return (
    <>
      <Resource table="pan_products" title="Ürünler, tasarım ve teknik föy" companyId={company.id} order={{ column: 'created_at' }} defaults={{ status: 'tasarim', gender: 'unisex', currency: 'TRY' }}
        extraActions={(r) => <button className="btn sm ghost" onClick={() => setVariantsOf(r)}>Beden / renk / SKU</button>}
        fields={[
          { key: 'code', label: 'Model kodu (A-Z, 0-9)', required: true, placeholder: 'ör. KRD01' }, { key: 'name', label: 'Ürün', required: true },
          { key: 'collection_id', label: 'Koleksiyon', type: 'ref', ref: { table: 'pan_collections', label: 'name' } }, { key: 'category', label: 'Kategori', required: true, placeholder: 'ör. Hırka' },
          { key: 'gender', label: 'Hedef', type: 'select', options: [['kadin', 'Kadın'], ['erkek', 'Erkek'], ['unisex', 'Unisex']] },
          { key: 'fabric', label: 'Kumaş', list: false }, { key: 'composition', label: 'İçerik (%)', list: false },
          { key: 'unit_cost', label: 'Birim maliyet', type: 'money' }, { key: 'sale_price', label: 'Satış fiyatı', type: 'money' }, { key: 'currency', label: 'Para birimi', list: false },
          { key: 'status', label: 'Durum', type: 'select', options: [['tasarim', 'Tasarım'], ['numune', 'Numune'], ['onayli', 'Onaylı'], ['uretim', 'Üretim'], ['satista', 'Satışta'], ['arsiv', 'Arşiv']] },
          { key: 'description', label: 'Açıklama ve teknik notlar', type: 'textarea', list: false },
        ]} />
      {variantsOf && <Modal title={`${variantsOf.name}: beden, renk, SKU ve barkod`} onClose={() => setVariantsOf(null)} wide>
        <VariantGenerator product={variantsOf} onDone={() => toast('Varyantlar oluşturuldu')} />
        <Resource table="pan_variants" title="Varyantlar" companyId={variantsOf.company_id} filter={{ product_id: variantsOf.id }} order={{ column: 'sku', ascending: true }} fields={[
          { key: 'size', label: 'Beden', required: true }, { key: 'color', label: 'Renk', required: true }, { key: 'sku', label: 'SKU', required: true }, { key: 'barcode', label: 'Barkod (EAN-13)' }, { key: 'min_stock', label: 'Kritik stok', type: 'number' }]} />
      </Modal>}
    </>
  );
}
function VariantGenerator({ product, onDone }: { product: Row; onDone: () => void }) {
  const toast = useToast(); const [sizes, setSizes] = useState('XS, S, M, L, XL'); const [colors, setColors] = useState('Siyah, Krem'); const [busy, setBusy] = useState(false);
  const code = (s: string) => s.toLocaleUpperCase('tr').normalize('NFKD').replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return <div className="card pad" style={{ marginBottom: 14 }}>
    <div className="form-grid"><div className="field"><label>Bedenler (virgülle)</label><input className="input" value={sizes} onChange={(e) => setSizes(e.target.value)} /></div><div className="field"><label>Renkler (virgülle)</label><input className="input" value={colors} onChange={(e) => setColors(e.target.value)} /></div></div>
    <button className="btn primary sm" style={{ marginTop: 12 }} disabled={busy} onClick={async () => {
      setBusy(true);
      const { count } = await supabase.from('pan_variants').select('id', { count: 'exact', head: true }).eq('company_id', product.company_id);
      let n = (count || 0) + 1; const rows: Row[] = [];
      for (const s of sizes.split(',').map((x) => x.trim()).filter(Boolean)) for (const c of colors.split(',').map((x) => x.trim()).filter(Boolean)) {
        rows.push({ company_id: product.company_id, product_id: product.id, size: s, color: c, sku: `PNM-${product.code}-${code(c)}-${s.toUpperCase()}`, barcode: ean13(`2${String(Date.now()).slice(-5)}${String(n++).padStart(6, '0')}`.slice(0, 12)) });
      }
      const { error } = await supabase.from('pan_variants').upsert(rows, { onConflict: 'product_id,size,color', ignoreDuplicates: true });
      setBusy(false); if (error) toast(error.message, true); else onDone();
    }}>SKU ve barkodları oluştur</button>
    <div className="faint" style={{ marginTop: 6 }}>SKU biçimi: PNM-MODEL-RENK-BEDEN. Barkodlar mağaza içi EAN-13 aralığındadır (2…); resmi GS1 öneki alındığında değiştirilebilir.</div>
  </div>;
}
function PanamaStock({ company }: { company: Company }) {
  const [stock, setStock] = useState<Row[] | null>(null); const [vars, setVars] = useState<Record<string, Row>>({});
  const load = useCallback(async () => {
    const [s, v] = await Promise.all([supabase.from('pan_stock').select('*').eq('company_id', company.id), supabase.from('pan_variants').select('id, sku, size, color, min_stock').eq('company_id', company.id)]);
    setStock(s.data || []); setVars(Object.fromEntries((v.data || []).map((x: Row) => [x.id, x])));
  }, [company.id]);
  useEffect(() => { load(); }, [load]);
  const total: Record<string, number> = {}; for (const s of stock || []) total[s.variant_id] = (total[s.variant_id] || 0) + s.qty;
  const crit = Object.values(vars).filter((v) => v.min_stock > 0 && (total[v.id] || 0) <= v.min_stock);
  return <div className="grid">
    {crit.length > 0 && <div className="banner bad">Kritik stok: {crit.map((v) => `${v.sku} (${total[v.id] || 0})`).join(', ')}</div>}
    <div className="card pad"><h3 className="h2">Beden ve renk bazında stok</h3>{!stock ? <Loader /> : !Object.keys(total).length ? <Empty title="Stok hareketi yok" /> :
      <div className="table-wrap"><table className="t"><thead><tr><th>SKU</th><th>Beden</th><th>Renk</th><th className="num">Adet</th></tr></thead><tbody>{Object.entries(total).map(([id, q]) => <tr key={id}><td>{vars[id]?.sku}</td><td>{vars[id]?.size}</td><td>{vars[id]?.color}</td><td className="num">{q}</td></tr>)}</tbody></table></div>}</div>
    <Resource table="pan_warehouses" title="Depolar" companyId={company.id} order={{ column: 'name', ascending: true }} fields={[{ key: 'name', label: 'Depo', required: true }, { key: 'address', label: 'Adres' }]} />
    <Resource table="pan_stock_movements" title="Stok giriş, çıkış, sayım, transfer ve fire" companyId={company.id} order={{ column: 'at' }} onSaved={load} defaults={{ reason: 'giris' }} fields={[
      { key: 'variant_id', label: 'Varyant (SKU)', type: 'ref', ref: { table: 'pan_variants', label: 'sku' }, required: true }, { key: 'warehouse_id', label: 'Depo', type: 'ref', ref: { table: 'pan_warehouses', label: 'name' }, required: true },
      { key: 'qty', label: 'Adet (+ giriş / − çıkış)', type: 'number', required: true }, { key: 'reason', label: 'Neden', type: 'select', options: [['giris', 'Giriş'], ['cikis', 'Çıkış'], ['sayim', 'Sayım farkı'], ['transfer', 'Depolar arası transfer'], ['fire', 'Fire / kusurlu'], ['iade', 'İade']] },
      { key: 'unit_cost', label: 'Birim maliyet', type: 'money', list: false }, { key: 'ref', label: 'Belge / not' }, { key: 'at', label: 'Zaman', type: 'datetime', form: false }]} />
  </div>;
}
function PanamaCommerce({ company }: { company: Company }) {
  const [tab, setTab] = useState('kanal');
  return <>
    <Tabs value={tab} onChange={setTab} tabs={[['kanal', 'Satış kanalları'], ['siparis', 'Siparişler'], ['musteri', 'Müşteriler'], ['kupon', 'Kuponlar ve kampanyalar']]} />
    {tab === 'kanal' && <><div className="banner info">Trendyol, Hepsiburada, Amazon, Shopify ve kendi siten için kanal kaydı açılabilir. Kanal bağlantısı (API anahtarı) sunucu tarafında tanımlandığında siparişler buraya kendiliğinden düşer; o zamana kadar kanal “bağlanmadı” görünür.</div>
      <Resource table="sales_channels" title="Satış kanalları" companyId={company.id} order={{ column: 'kind', ascending: true }} defaults={{ status: 'baglanmadi' }} fields={[{ key: 'kind', label: 'Kanal', type: 'select', required: true, options: [['web', 'Kendi site'], ['trendyol', 'Trendyol'], ['hepsiburada', 'Hepsiburada'], ['amazon', 'Amazon'], ['shopify', 'Shopify'], ['diger', 'Diğer']] }, { key: 'name', label: 'Ad', required: true }, { key: 'commission_rate', label: 'Komisyon (%)', type: 'number' }, { key: 'status', label: 'Durum', type: 'select', options: [['baglanmadi', 'Bağlanmadı'], ['test', 'Test'], ['aktif', 'Aktif'], ['durduruldu', 'Durduruldu']] }]} /></>}
    {tab === 'siparis' && <Resource table="pan_orders" title="Siparişler, kargo ve iade" companyId={company.id} order={{ column: 'ordered_at' }} emptyText="Henüz gerçek sipariş yok." defaults={{ status: 'yeni', currency: 'TRY' }} fields={[{ key: 'ordered_at', label: 'Tarih', type: 'datetime' }, { key: 'channel_id', label: 'Kanal', type: 'ref', ref: { table: 'sales_channels', label: 'name' } }, { key: 'external_id', label: 'Sipariş no' }, { key: 'customer_id', label: 'Müşteri', type: 'ref', ref: { table: 'pan_customers', label: 'full_name' } }, { key: 'total', label: 'Tutar', type: 'money' }, { key: 'shipping_cost', label: 'Kargo', type: 'money', list: false }, { key: 'commission', label: 'Komisyon', type: 'money', list: false }, { key: 'status', label: 'Durum', type: 'select', options: [['yeni', 'Yeni'], ['hazirlaniyor', 'Hazırlanıyor'], ['kargoda', 'Kargoda'], ['teslim', 'Teslim'], ['iade', 'İade'], ['iptal', 'İptal']] }, { key: 'carrier', label: 'Kargo firması', list: false }, { key: 'tracking_no', label: 'Takip no', list: false }]} />}
    {tab === 'musteri' && <Resource table="pan_customers" title="Müşteriler" companyId={company.id} order={{ column: 'created_at' }} emptyText="Henüz gerçek müşteri yok." fields={[{ key: 'full_name', label: 'Ad soyad', required: true }, { key: 'email', label: 'E-posta', type: 'email' }, { key: 'phone', label: 'Telefon' }, { key: 'city', label: 'Şehir' }]} />}
    {tab === 'kupon' && <Resource table="pan_coupons" title="Kuponlar" companyId={company.id} order={{ column: 'created_at' }} defaults={{ kind: 'yuzde', active: true }} fields={[{ key: 'code', label: 'Kod', required: true }, { key: 'kind', label: 'Tür', type: 'select', options: [['yuzde', 'Yüzde'], ['tutar', 'Tutar']] }, { key: 'value', label: 'Değer', type: 'number', required: true }, { key: 'starts_on', label: 'Başlangıç', type: 'date' }, { key: 'ends_on', label: 'Bitiş', type: 'date' }, { key: 'max_uses', label: 'Kullanım sınırı', type: 'number' }, { key: 'active', label: 'Etkin', type: 'bool' }]} />}
  </>;
}
function PanamaFinance({ company }: { company: Company }) {
  const [d, setD] = useState<{ products: Row[]; orders: Row[]; prod: Row[]; channels: Row[] } | null>(null);
  useEffect(() => { Promise.all([supabase.from('pan_products').select('*').eq('company_id', company.id).is('archived_at', null), supabase.from('pan_orders').select('*').eq('company_id', company.id).is('archived_at', null), supabase.from('pan_production_orders').select('*').eq('company_id', company.id).is('archived_at', null), supabase.from('sales_channels').select('*').eq('company_id', company.id)]).then(([a, b, c, e]) => setD({ products: a.data || [], orders: b.data || [], prod: c.data || [], channels: e.data || [] })); }, [company.id]);
  if (!d) return <Loader />;
  const kdv = 0.2;
  return <div className="grid">
    <div className="card pad"><h3 className="h2">Ürün başına maliyet ve kâr marjı (girdiğin maliyet ve fiyatlara göre)</h3>
      {!d.products.length ? <Empty title="Ürün yok" /> : <div className="table-wrap"><table className="t"><thead><tr><th>Ürün</th><th className="num">Birim maliyet</th><th className="num">Satış (KDV dahil)</th><th className="num">KDV hariç</th><th className="num">Brüt kâr</th><th className="num">Marj</th>{d.channels.filter((c) => c.commission_rate).map((c) => <th key={c.id} className="num">{c.name} net</th>)}</tr></thead><tbody>
        {d.products.map((p) => { const net = p.sale_price ? Number(p.sale_price) / (1 + kdv) : null; const gross = net != null && p.unit_cost != null ? net - Number(p.unit_cost) : null; return <tr key={p.id}><td>{p.name}</td><td className="num">{money(p.unit_cost, p.currency)}</td><td className="num">{money(p.sale_price, p.currency)}</td><td className="num">{net != null ? money(net, p.currency) : '—'}</td><td className="num">{gross != null ? money(gross, p.currency) : '—'}</td><td className="num">{gross != null && net ? `%${((gross / net) * 100).toFixed(1)}` : '—'}</td>
          {d.channels.filter((c) => c.commission_rate).map((c) => <td key={c.id} className="num">{gross != null && p.sale_price ? money(gross - Number(p.sale_price) * Number(c.commission_rate) / 100, p.currency) : '—'}</td>)}</tr>; })}
      </tbody></table></div>}
      <div className="faint" style={{ marginTop: 8 }}>Hesap KDV %20 varsayar; kargo ve pazaryeri komisyonu kanal kaydındaki orana göre düşülür. Vergi danışmanınla teyit et.</div></div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px,1fr))' }}>
      <div className="card pad"><b>Üretim maliyeti (açık siparişler)</b><div style={{ fontSize: 22, marginTop: 6 }}>{money(d.prod.filter((x) => x.stage !== 'iptal').reduce((a, x) => a + x.quantity * Number(x.unit_cost || 0), 0))}</div></div>
      <div className="card pad"><b>Fire / kusurlu</b><div style={{ fontSize: 22, marginTop: 6 }}>{num(d.prod.reduce((a, x) => a + x.defect_qty, 0))} adet</div></div>
      <div className="card pad"><b>Satış</b><div style={{ fontSize: 22, marginTop: 6 }}>{d.orders.length ? money(d.orders.filter((o) => !['iptal', 'iade'].includes(o.status)).reduce((a, o) => a + Number(o.total), 0)) : 'Henüz satış yok'}</div></div>
    </div>
  </div>;
}

// ================= CONSILIA =================
export function Consilia({ company }: { company: Company }) {
  const [tab, setTab] = useState('ozet');
  return <>
    <Tabs value={tab} onChange={setTab} tabs={[['ozet', 'Genel durum'], ['model', 'Modeller'], ['performans', 'Model performansı'], ['telemetri', 'Kullanım ve maliyet'], ['geri', 'Kullanıcı geri bildirimi'], ['github', 'Güncellemeler']]} />
    {tab === 'ozet' && <ConsiliaOverview company={company} />}
    {tab === 'model' && <ConsiliaModels />}
    {tab === 'performans' && <HubTable action="consilia.scores" cols={[['category', 'Kategori'], ['model', 'Model'], ['score', 'Puan'], ['answers', 'Yanıt'], ['up', '👍'], ['down', '👎'], ['fails', 'Hata'], ['ms', 'Ort. ms']]} />}
    {tab === 'telemetri' && <HubTable action="consilia.telemetry" cols={[['created_at', 'Zaman'], ['kind', 'Tür'], ['provider', 'Sağlayıcı'], ['model', 'Model'], ['status', 'Durum'], ['duration_ms', 'ms'], ['input_tokens', 'Girdi token'], ['output_tokens', 'Çıktı token'], ['cost_usd', 'USD']]} />}
    {tab === 'geri' && <HubTable action="consilia.feedback" cols={[['created_at', 'Zaman'], ['vote', 'Oy'], ['reason', 'Neden'], ['note', 'Not'], ['skill', 'Beceri'], ['model', 'Model'], ['reviewed', 'İncelendi']]} />}
    {tab === 'github' && <GithubPanel repo={company.github_repo} companyId={company.id} />}
  </>;
}
function ConsiliaOverview({ company }: { company: Company }) {
  const [m, setM] = useState<Row[] | null>(null);
  useEffect(() => { supabase.from('metrics_latest').select('*').eq('company_id', company.id).then(({ data }) => setM(data || [])); }, [company.id]);
  if (!m) return <Loader />;
  const g = (s: string, k: string) => m.find((x) => x.source === s && x.metric === k);
  const items: [string, string, string][] = [['consilia', 'users', 'Kullanıcı'], ['consilia', 'conversations', 'Sohbet'], ['consilia', 'messages24h', 'Mesaj (24 sa)'], ['consilia', 'premium', 'Premium abone'], ['consilia', 'ai_calls24h', 'Yapay zekâ çağrısı (24 sa)'], ['consilia', 'error_rate24h', 'Hata oranı %'], ['consilia', 'tokens24h', 'Token (24 sa)'], ['consilia', 'cost_usd24h', 'Maliyet USD (24 sa)'], ['consilia', 'active_models', 'Etkin model'], ['consilia', 'feedback_open', 'İncelenmemiş geri bildirim']];
  const any = items.some(([s, k]) => g(s, k));
  return <div className="grid">
    {!any && <div className="banner warn">Consilia verisi henüz alınmadı. Bağlantı anahtarı (CONSILIA_SERVICE_ROLE_KEY) tanımlanınca ana ekrandaki “Şimdi güncelle” ile dolar.</div>}
    <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px,1fr))' }}>{items.map(([s, k, l]) => { const x = g(s, k); return <div key={k} className="card stat" style={{ padding: 14 }}><b style={{ fontSize: 22 }}>{x?.value != null ? num(Number(x.value)) : '—'}</b><span>{l}{x ? ` · ${dateTime(x.captured_at)}` : ''}</span></div>; })}</div>
    <div className="faint">Görsel, video, ses üretimi ve nesne silme Consilia Studio içinde çalışır; sunucu çapında üretim maliyeti için Consilia README’sine göre ayrı telemetri gerekir.</div>
  </div>;
}
function ConsiliaModels() {
  const toast = useToast(); const { isOwner } = useAuth();
  const { data, err, reload } = useHub<Row[]>('consilia.models', {}, []);
  const [c, setC] = useState<Row | null>(null);
  if (err) return <Pending msg={err} />; if (!data) return <Loader />;
  return <div className="card pad"><div className="table-wrap"><table className="t"><thead><tr><th>Model</th><th>Görsel</th><th className="num">Bağlam</th><th>Son görülme</th><th>Durum</th><th /></tr></thead><tbody>{data.map((m) => <tr key={m.slug}><td><b>{m.name || m.slug}</b><div className="faint">{m.slug}</div></td><td>{m.vision ? 'Evet' : '—'}</td><td className="num">{num(m.context)}</td><td className="faint">{date(m.last_seen)}</td><td><span className={`pill ${m.active ? 'ok' : ''}`}>{m.active ? 'Etkin' : 'Kapalı'}</span></td><td>{isOwner && <button className="btn sm ghost" onClick={() => setC(m)}>{m.active ? 'Kapat' : 'Aç'}</button>}</td></tr>)}</tbody></table></div>
    {c && <Confirm title={`${c.name || c.slug} ${c.active ? 'kapatılsın' : 'açılsın'} mı?`} body="Değişiklik Consilia’da hemen geçerli olur." onClose={() => setC(null)} onConfirm={async () => { try { await callHub('consilia.setModel', { slug: c.slug, active: !c.active }); toast('Consilia güncellendi'); reload(); } catch (e) { toast((e as Error).message, true); } }} />}
  </div>;
}
function HubTable({ action, cols }: { action: string; cols: [string, string][] }) {
  const { data, err } = useHub<Row[]>(action, {}, [action]);
  if (err) return <Pending msg={err} />; if (!data) return <Loader />;
  if (!data.length) return <div className="card"><Empty title="Kayıt yok" /></div>;
  return <div className="card pad"><div className="table-wrap"><table className="t"><thead><tr>{cols.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead><tbody>{data.map((r, i) => <tr key={i}>{cols.map(([k]) => <td key={k}>{k === 'created_at' || k === 'updated_at' ? dateTime(r[k]) : typeof r[k] === 'boolean' ? (r[k] ? 'Evet' : 'Hayır') : r[k] ?? '—'}</td>)}</tr>)}</tbody></table></div></div>;
}
