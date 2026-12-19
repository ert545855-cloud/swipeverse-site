// Güvenlik, üyeler, onaylar, bildirimler ve işlem kaydı ekranları.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { supabase, callHub, logEvent, type Row } from '../lib/supabase';
import { Confirm, Empty, Loader, Modal, useToast } from '../components/ui';
import { useAuth } from '../lib/auth';
import { dateTime, ago } from '../lib/format';
import { useCompanies, useRealtime } from '../lib/data';
import { usePrefs } from '../lib/prefs';
import { exportExcel } from '../lib/export';

export function Security() {
  const toast = useToast(); const { signOut, isAdmin, member } = useAuth();
  const [sessions, setSessions] = useState<Row[] | null>(null);
  const [factors, setFactors] = useState<Row[]>([]);
  const [events, setEvents] = useState<Row[] | null>(null);
  const { prefs, save } = usePrefs();
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('my_sessions'); setSessions(data || []);
    const f = await supabase.auth.mfa.listFactors(); setFactors((f.data?.all || []) as Row[]);
    if (isAdmin) { const { data: e } = await supabase.rpc('auth_events', { p_limit: 100 }); setEvents(e || []); }
  }, [isAdmin]);
  useEffect(() => { load(); }, [load]);
  const addPasskey = async () => {
    const { error } = await (supabase.auth.mfa as any).webauthn.register({ friendlyName: `Passkey ${new Date().toISOString().slice(0, 10)}` });
    if (error) toast('Passkey eklenemedi: ' + error.message + ' (Supabase projesinde WebAuthn MFA açık olmalı.)', true); else { await logEvent('passkey_eklendi'); toast('Passkey eklendi'); load(); }
  };
  const failed = (events || []).filter((e) => /verification_attempted|repeated|recovery/.test(e.action));
  return <Shell title="Güvenlik ve oturumlar">
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
      <div className="card pad"><h3 className="h2">İki aşamalı doğrulama</h3>
        {factors.filter((f) => f.status === 'verified').map((f) => <div key={f.id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}><span>{f.factor_type === 'totp' ? 'Doğrulama uygulaması' : 'Passkey'} <span className="faint">{f.friendly_name}</span></span><span className="faint">{dateTime(f.created_at)}</span></div>)}
        <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={addPasskey}>Passkey ekle</button></div>
        <p className="faint">İki aşamalı doğrulama zorunludur ve kapatılamaz; veritabanı iki aşamadan geçmemiş oturumlara hiçbir veri vermez.</p>
      </div>
      <div className="card pad"><h3 className="h2">Görünüm</h3>
        <div className="row">{(['system', 'dark', 'light'] as const).map((t) => <button key={t} className={`btn sm${prefs.theme === t ? ' primary' : ''}`} onClick={() => save({ theme: t })}>{t === 'system' ? 'Sistem' : t === 'dark' ? 'Koyu' : 'Açık'}</button>)}</div>
        <p className="faint" style={{ marginTop: 10 }}>Oturum açan: {member?.display_name}</p>
      </div>
    </div>
    <div className="card pad" style={{ marginTop: 16 }}><div className="row" style={{ marginBottom: 10 }}><h3 className="h2" style={{ margin: 0, flex: 1 }}>Oturumlar ve cihazlar</h3><button className="btn sm danger" onClick={async () => { await signOut('others'); toast('Diğer tüm cihazlardan çıkış yapıldı'); load(); }}>Diğer cihazlardan çıkış yap</button></div>
      {!sessions ? <Loader /> : <div className="table-wrap"><table className="t"><thead><tr><th>Cihaz</th><th>IP</th><th>Seviye</th><th>Son etkinlik</th><th /></tr></thead><tbody>{sessions.map((s) => <tr key={s.id}><td style={{ maxWidth: 420 }}>{s.user_agent || '—'} {s.current && <span className="pill ok">Bu cihaz</span>}</td><td>{s.ip}</td><td>{s.aal === 'aal2' ? '2 aşamalı' : 'Tek aşama'}</td><td className="faint">{ago(s.updated_at)}</td><td>{!s.current && <button className="btn sm ghost" onClick={async () => { const { error } = await supabase.rpc('end_session', { p_session: s.id }); if (error) toast(error.message, true); else { toast('Oturum sonlandırıldı'); load(); } }}>Sonlandır</button>}</td></tr>)}</tbody></table></div>}
    </div>
    {isAdmin && <div className="card pad" style={{ marginTop: 16 }}><h3 className="h2">Giriş olayları ve şüpheli girişler</h3>
      {failed.length > 0 && <div className="banner warn">Son kayıtlarda {failed.length} başarısız doğrulama / şüpheli olay var.</div>}
      {!events ? <Loader /> : !events.length ? <Empty title="Kayıt yok" /> : <div className="table-wrap"><table className="t"><thead><tr><th>Zaman</th><th>Olay</th><th>Hesap</th><th>IP</th></tr></thead><tbody>{events.map((e, i) => <tr key={i}><td className="faint">{dateTime(e.at)}</td><td><span className={`pill ${/verification_attempted|repeated/.test(e.action) ? 'warn' : ''}`}>{e.action}</span></td><td>{e.actor}</td><td>{e.ip}</td></tr>)}</tbody></table></div>}
    </div>}
  </Shell>;
}

export function Members() {
  const toast = useToast(); const { isOwner, member: me } = useAuth(); const { data: companies } = useCompanies();
  const [rows, setRows] = useState<Row[] | null>(null); const [inv, setInv] = useState(false);
  const [f, setF] = useState<Row>({ email: '', name: '', role: 'staff', companies: [], companyRole: 'editor' });
  const [end, setEnd] = useState<Row | null>(null);
  const load = useCallback(() => { supabase.from('members').select('*').order('created_at').then(({ data }) => setRows(data || [])); }, []);
  useEffect(() => { load(); }, [load]);
  if (!isOwner) return <Shell title="Üyeler"><div className="banner warn">Bu sayfa yalnız sahibe açık.</div></Shell>;
  return <Shell title="Üyeler ve yetkiler" actions={<button className="btn sm primary" onClick={() => setInv(true)}>Üye davet et</button>}>
    <div className="banner info">Dışarıdan kayıt kapalıdır. Yeni kişi yalnız buradan, sahip tarafından davet edilir; davet edilen kişi kendi şifresini belirler ve ilk girişte iki aşamalı doğrulamayı kurmak zorundadır.</div>
    <div className="card pad">{!rows ? <Loader /> : <div className="table-wrap"><table className="t"><thead><tr><th>Ad</th><th>Rol</th><th>Durum</th><th>Eklenme</th><th /></tr></thead><tbody>
      {rows.map((m) => <tr key={m.user_id}><td>{m.display_name}</td>
        <td>{m.user_id === me?.user_id ? <span className="pill">Sahip</span> : <select className="input" style={{ height: 30 }} value={m.role} onChange={async (e) => { const { error } = await supabase.from('members').update({ role: e.target.value }).eq('user_id', m.user_id); if (error) toast(error.message, true); else load(); }}>{[['admin', 'Yönetici'], ['manager', 'Müdür'], ['staff', 'Personel'], ['viewer', 'İzleyici']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</td>
        <td><span className={`pill ${m.active ? 'ok' : ''}`}>{m.active ? 'Etkin' : 'Kapalı'}</span></td><td className="faint">{dateTime(m.created_at)}</td>
        <td style={{ whiteSpace: 'nowrap' }}>{m.user_id !== me?.user_id && <><button className="btn sm ghost" onClick={async () => { const { error } = await supabase.from('members').update({ active: !m.active }).eq('user_id', m.user_id); if (error) toast(error.message, true); else { if (m.active) await supabase.rpc('end_all_sessions', { p_user: m.user_id }); load(); } }}>{m.active ? 'Erişimi kapat' : 'Erişimi aç'}</button><button className="btn sm ghost danger" onClick={() => setEnd(m)}>Oturumlarını sonlandır</button></>}</td></tr>)}
    </tbody></table></div>}</div>
    {inv && <Modal title="Üye davet et" onClose={() => setInv(false)}>
      <form onSubmit={async (e) => { e.preventDefault(); try { await callHub('member.invite', f); toast('Davet e-postası gönderildi'); setInv(false); load(); } catch (err) { toast((err as Error).message, true); } }}>
        <div className="form-grid">
          <div className="field"><label>E-posta *</label><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div className="field"><label>Ad</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="field"><label>Rol</label><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="admin">Yönetici (tüm şirketler)</option><option value="manager">Müdür</option><option value="staff">Personel</option><option value="viewer">İzleyici</option></select></div>
          <div className="field"><label>Şirket yetkisi</label><select className="input" value={f.companyRole} onChange={(e) => setF({ ...f, companyRole: e.target.value })}><option value="editor">Düzenleyebilir</option><option value="viewer">Yalnız görür</option></select></div>
          <div className="field full"><label>Erişebileceği şirketler</label><div className="row">{(companies || []).map((c) => <label key={c.id} className="pill"><input type="checkbox" checked={f.companies.includes(c.id)} onChange={(e) => setF({ ...f, companies: e.target.checked ? [...f.companies, c.id] : f.companies.filter((x: string) => x !== c.id) })} /> {c.name}</label>)}</div></div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button type="button" className="btn" onClick={() => setInv(false)}>Vazgeç</button><button className="btn primary">Davet gönder</button></div>
      </form>
    </Modal>}
    {end && <Confirm title={`${end.display_name}: tüm oturumlar sonlandırılsın mı?`} body="Kişi tüm cihazlardan çıkarılır; yeniden girmek için şifre ve iki aşamalı doğrulama gerekir." danger confirmLabel="Sonlandır" onClose={() => setEnd(null)} onConfirm={async () => { const { data, error } = await supabase.rpc('end_all_sessions', { p_user: end.user_id }); if (error) toast(error.message, true); else toast(`${data} oturum sonlandırıldı`); }} />}
  </Shell>;
}

const KIND: Record<string, string> = { render_restart: 'Render yeniden başlatma', render_deploy: 'Render dağıtımı', render_rollback: 'Render geri alma', swipeup_announcement: 'SwipeUp bildirimi', swipeup_content_delete: 'SwipeUp içerik silme', swipeup_maintenance: 'SwipeUp bakım modu' };
export function Approvals() {
  const toast = useToast(); const { isOwner } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const load = useCallback(() => { supabase.from('approvals').select('*').order('requested_at', { ascending: false }).limit(100).then(({ data }) => setRows(data || [])); }, []);
  useEffect(() => { load(); }, [load]);
  useRealtime(['approvals'], load);
  const decide = async (r: Row, status: 'approved' | 'rejected') => { const { data: u } = await supabase.auth.getUser(); const { error } = await supabase.from('approvals').update({ status, decided_by: u.user!.id }).eq('id', r.id); if (error) toast(error.message, true); else load(); };
  const run = async (r: Row) => { try { await callHub('approval.execute', { id: r.id }); toast('İşlem yürütüldü'); } catch (e) { toast((e as Error).message, true); } load(); };
  return <Shell title="Onaylar">
    <div className="banner info">Canlı dağıtım, yeniden başlatma, geri alma, toplu bildirim ve silme gibi kritik işlemler önce burada onay bekler. Yalnız sahip onaylar; onaydan sonra 30 dakika içinde “Yürüt” ile çalıştırılır ve tek seferliktir.</div>
    <div className="card pad">{!rows ? <Loader /> : !rows.length ? <Empty title="Onay talebi yok" /> : <div className="table-wrap"><table className="t"><thead><tr><th>Talep</th><th>Tür</th><th>Zaman</th><th>Durum</th><th /></tr></thead><tbody>
      {rows.map((r) => <tr key={r.id}><td>{r.title}{r.result?.error && <div className="faint" style={{ color: 'var(--bad)' }}>{r.result.error}</div>}</td><td>{KIND[r.kind] || r.kind}</td><td className="faint">{dateTime(r.requested_at)}</td>
        <td><span className={`pill ${r.status === 'executed' ? 'ok' : r.status === 'pending' ? 'warn' : ['failed', 'rejected', 'expired'].includes(r.status) ? 'bad' : 'info'}`}>{{ pending: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', executed: 'Yürütüldü', failed: 'Başarısız', expired: 'Süresi doldu' }[r.status as string]}</span></td>
        <td style={{ whiteSpace: 'nowrap' }}>{isOwner && r.status === 'pending' && <><button className="btn sm" onClick={() => decide(r, 'approved')}>Onayla</button><button className="btn sm ghost" onClick={() => decide(r, 'rejected')}>Reddet</button></>}{isOwner && r.status === 'approved' && <button className="btn sm primary" onClick={() => run(r)}>Yürüt</button>}</td></tr>)}
    </tbody></table></div>}</div>
  </Shell>;
}

const CATS: Record<string, string> = { odeme: 'Ödemeler', vergi: 'Vergi', gorev: 'Görevler', kesinti: 'Sunucu kesintisi', stok: 'Kritik stok', alan_adi: 'Alan adı', guvenlik: 'Güvenlik', siparis: 'Sipariş', guncelleme: 'Uygulama güncellemesi', rapor: 'Raporlar', hedef: 'Hedefler' };
export function Notifications() {
  const { data: companies } = useCompanies(); const { prefs, save } = usePrefs();
  const [rows, setRows] = useState<Row[] | null>(null); const [brand, setBrand] = useState(''); const [cat, setCat] = useState(''); const [unread, setUnread] = useState(true);
  const load = useCallback(() => {
    let q = supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(300);
    if (brand) q = q.eq('company_id', brand); if (cat) q = q.eq('category', cat); if (unread) q = q.is('read_at', null);
    q.then(({ data }) => setRows(data || []));
  }, [brand, cat, unread]);
  useEffect(() => { load(); }, [load]);
  useRealtime(['notifications'], load);
  const name = Object.fromEntries((companies || []).map((c) => [c.id, c.name]));
  const muted = Object.entries(prefs.notification_filters || {}).filter(([, v]) => v === false).map(([k]) => k);
  const list = (rows || []).filter((r) => !muted.includes(r.category));
  return <Shell title="Bildirimler" actions={<button className="btn sm" onClick={async () => { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null); load(); }}>Tümünü okundu yap</button>}>
    <div className="row" style={{ marginBottom: 14 }}>
      <select className="input" style={{ width: 'auto', height: 36 }} value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">Tüm markalar</option>{(companies || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select className="input" style={{ width: 'auto', height: 36 }} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Tüm türler</option>{Object.entries(CATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <label className="pill"><input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} /> Yalnız okunmamış</label>
    </div>
    <div className="card pad" style={{ marginBottom: 14 }}><b>Bildirim türleri</b><div className="row" style={{ marginTop: 8 }}>{Object.entries(CATS).map(([k, l]) => <label key={k} className="pill"><input type="checkbox" checked={!muted.includes(k)} onChange={(e) => save({ notification_filters: { ...prefs.notification_filters, [k]: e.target.checked } })} /> {l}</label>)}</div></div>
    <div className="card pad">{!rows ? <Loader /> : !list.length ? <Empty title="Bildirim yok" /> : list.map((n) => <div key={n.id} className="row" style={{ padding: '10px 0', borderTop: '1px solid var(--line)', alignItems: 'flex-start' }}>
      <span className={`status-dot ${n.severity === 'critical' ? 'bad' : n.severity === 'warning' ? 'warn' : 'ok'}`} style={{ marginTop: 7 }} />
      <div style={{ flex: 1 }}><b>{n.title}</b> <span className="faint">{name[n.company_id] || 'Grup'} · {CATS[n.category] || n.category} · {ago(n.created_at)}</span><div className="muted">{n.body}</div></div>
      {n.link && <Link className="btn sm ghost" to={n.link}>Aç</Link>}
      {!n.read_at && <button className="btn sm ghost" onClick={async () => { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id); load(); }}>Okundu</button>}
    </div>)}</div>
  </Shell>;
}

export function Audit() {
  const [rows, setRows] = useState<Row[] | null>(null); const [q, setQ] = useState(''); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(500).then(({ data, error }) => { if (error) setErr(error.message); setRows(data || []); }); }, []);
  const list = (rows || []).filter((r) => !q || JSON.stringify(r).toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));
  return <Shell title="İşlem kaydı" actions={<button className="btn sm" disabled={!list.length} onClick={() => exportExcel('İşlem kaydı', list.map((r) => ({ Zaman: dateTime(r.at), Kişi: r.actor_email || '', İşlem: r.action, Tablo: r.entity || '', Kayıt: r.entity_id || '' })))}>Excel</button>}>
    <div className="banner info">Tüm kritik işlemler ve kayıt değişiklikleri buraya otomatik düşer. Kayıtlar değiştirilemez ve silinemez.</div>
    <input className="input" style={{ maxWidth: 320, marginBottom: 12 }} placeholder="Kayıtlarda ara…" value={q} onChange={(e) => setQ(e.target.value)} />
    {err && <div className="banner warn">{err}</div>}
    <div className="card pad">{!rows ? <Loader /> : !list.length ? <Empty title="Kayıt yok" /> : <div className="table-wrap"><table className="t"><thead><tr><th>Zaman</th><th>Kişi</th><th>İşlem</th><th>Kayıt</th><th>Ayrıntı</th></tr></thead><tbody>{list.map((r) => <tr key={r.id}><td className="faint" style={{ whiteSpace: 'nowrap' }}>{dateTime(r.at)}</td><td>{r.actor_email || 'sistem'}</td><td><span className="pill">{r.action}</span></td><td>{r.entity}</td><td className="faint" style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={JSON.stringify(r.detail)}>{JSON.stringify(r.detail).slice(0, 140)}</td></tr>)}</tbody></table></div>}</div>
  </Shell>;
}
