import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { supabase, type Row } from '../lib/supabase';
import { Confirm, useToast } from '../components/ui';
import { useAuth } from '../lib/auth';
import type { Company } from '../lib/data';

const MODS: [string, string][] = [['finans', 'Finans'], ['ik', 'İnsan kaynakları'], ['pazarlama', 'Pazarlama'], ['proje', 'Proje ve görevler'], ['teknoloji', 'Teknoloji'], ['dokuman', 'Dokümanlar'], ['swipeup', 'SwipeUp köprüsü'], ['oyun', 'Oyun yönetimi'], ['panama', 'Moda / ürün (PANAMA tipi)'], ['consilia', 'Yapay zekâ ürünü']];
const slugify = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function CompanyForm({ initial, onSaved }: { initial?: Company; onSaved: (c: Row) => void }) {
  const toast = useToast();
  const [v, setV] = useState<Row>(initial ? { ...initial, primary: initial.colors.primary, accent: initial.colors.accent } : { name: '', slug: '', sector: '', primary: '#111118', accent: '#7c5cff', domain: '', github_repo: '', server_ref: '', database_ref: '', modules: ['finans', 'proje', 'dokuman'], status: 'setup' });
  const [logo, setLogo] = useState<File | null>(null);
  const [members, setMembers] = useState<Row[]>([]); const [staff, setStaff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: string, x: any) => setV((o) => ({ ...o, [k]: x }));
  useEffect(() => {
    supabase.from('members').select('user_id, display_name, role').eq('active', true).then(({ data }) => setMembers(data || []));
    if (initial) supabase.from('company_members').select('user_id').eq('company_id', initial.id).then(({ data }) => setStaff((data || []).map((x: Row) => x.user_id)));
  }, [initial]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      let logo_path = v.logo_path || null;
      if (logo) {
        if (logo.size > 5 * 1024 * 1024) throw new Error('Logo 5 MB’tan küçük olmalı.');
        const ext = (logo.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z]/g, '');
        const path = `${v.slug}/${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from('vexora-logos').upload(path, logo, { contentType: logo.type });
        if (error) throw error;
        logo_path = supabase.storage.from('vexora-logos').getPublicUrl(path).data.publicUrl;
      }
      const repo = String(v.github_repo || '').trim().replace(/^https:\/\/github\.com\//, '');
      if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('GitHub deposu “sahip/depo” biçiminde olmalı.');
      const row = { name: v.name.trim(), slug: v.slug, sector: v.sector || null, colors: { primary: v.primary, accent: v.accent }, domain: v.domain || null, github_repo: repo || null, server_ref: v.server_ref || null, database_ref: v.database_ref || null, modules: v.modules, status: v.status, logo_path };
      const q = initial ? supabase.from('companies').update(row).eq('id', initial.id).select().single() : supabase.from('companies').insert({ ...row, kind: 'brand' }).select().single();
      const { data, error } = await q; if (error) throw error;
      // Yetkili personel (sahip/yönetici zaten her şirketi görür)
      const prev = initial ? (await supabase.from('company_members').select('user_id').eq('company_id', data.id)).data?.map((x: Row) => x.user_id) || [] : [];
      const add = staff.filter((x) => !prev.includes(x));
      if (add.length) { const { error: e2 } = await supabase.from('company_members').insert(add.map((u) => ({ company_id: data.id, user_id: u, role: 'editor' }))); if (e2) throw e2; }
      for (const u of prev.filter((x) => !staff.includes(x))) await supabase.from('company_members').delete().eq('company_id', data.id).eq('user_id', u);
      toast(initial ? 'Şirket güncellendi' : 'Şirket oluşturuldu; ana ekranda kutucuğu hazır'); onSaved(data);
    } catch (err) { toast((err as Error).message, true); } finally { setBusy(false); }
  };
  return (
    <form className="card pad" onSubmit={submit}>
      <div className="form-grid">
        <div className="field"><label>Şirket adı *</label><input className="input" required value={v.name} onChange={(e) => { set('name', e.target.value); if (!initial) set('slug', slugify(e.target.value)); }} /></div>
        <div className="field"><label>Kısa ad (adres) *</label><input className="input" required pattern="[a-z0-9-]{2,40}" disabled={!!initial} value={v.slug} onChange={(e) => set('slug', slugify(e.target.value))} /></div>
        <div className="field"><label>Sektör</label><input className="input" value={v.sector || ''} onChange={(e) => set('sector', e.target.value)} /></div>
        <div className="field"><label>Logo (PNG, JPG, WEBP, SVG · en çok 5 MB)</label><input className="input" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => setLogo(e.target.files?.[0] || null)} /></div>
        <div className="field"><label>Ana renk</label><input className="input" type="color" value={v.primary} onChange={(e) => set('primary', e.target.value)} /></div>
        <div className="field"><label>Vurgu rengi</label><input className="input" type="color" value={v.accent} onChange={(e) => set('accent', e.target.value)} /></div>
        <div className="field"><label>Alan adı</label><input className="input" placeholder="ornek.com" value={v.domain || ''} onChange={(e) => set('domain', e.target.value)} /></div>
        <div className="field"><label>GitHub deposu</label><input className="input" placeholder="ert545855-cloud/depo" value={v.github_repo || ''} onChange={(e) => set('github_repo', e.target.value)} /></div>
        <div className="field"><label>Sunucu bağlantısı</label><input className="input" placeholder="render:srv-… ya da hostinger:alanadi" value={v.server_ref || ''} onChange={(e) => set('server_ref', e.target.value)} /></div>
        <div className="field"><label>Veritabanı bağlantısı</label><input className="input" placeholder="supabase:proje-ref" value={v.database_ref || ''} onChange={(e) => set('database_ref', e.target.value)} /><span className="faint">Yalnız tanım; şifre/anahtar buraya yazılmaz, Edge Function Secrets’a girilir.</span></div>
        <div className="field"><label>Durum</label><select className="input" value={v.status} onChange={(e) => set('status', e.target.value)}><option value="setup">Kuruluş modu</option><option value="active">Aktif</option></select></div>
        <div className="field full"><label>Kullanılacak modüller</label><div className="row">{MODS.map(([k, l]) => <label key={k} className="pill" style={{ cursor: 'pointer' }}><input type="checkbox" checked={v.modules.includes(k)} onChange={(e) => set('modules', e.target.checked ? [...v.modules, k] : v.modules.filter((x: string) => x !== k))} /> {l}</label>)}</div></div>
        <div className="field full"><label>Yetkili personel</label><div className="row">{members.filter((m) => !['owner', 'admin'].includes(m.role)).map((m) => <label key={m.user_id} className="pill" style={{ cursor: 'pointer' }}><input type="checkbox" checked={staff.includes(m.user_id)} onChange={(e) => setStaff((s) => (e.target.checked ? [...s, m.user_id] : s.filter((x) => x !== m.user_id)))} /> {m.display_name}</label>)}{!members.filter((m) => !['owner', 'admin'].includes(m.role)).length && <span className="faint">Sahip ve yöneticiler tüm şirketleri zaten görür. Personel için önce Üyeler sayfasından davet gönder.</span>}</div></div>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button className="btn primary" disabled={busy}>{busy ? 'Kaydediliyor…' : initial ? 'Kaydet' : 'Şirketi oluştur'}</button></div>
    </form>
  );
}

export default function NewCompany() {
  const nav = useNavigate(); const { isAdmin } = useAuth();
  return <Shell title="Yeni şirket ekle">{isAdmin ? <CompanyForm onSaved={(c) => nav(`/sirket/${c.slug}`)} /> : <div className="banner warn">Şirket eklemek için yönetici yetkisi gerekir.</div>}</Shell>;
}

export function CompanySettings({ company }: { company: Company }) {
  const toast = useToast(); const nav = useNavigate(); const [ask, setAsk] = useState(false);
  return <div className="grid">
    <CompanyForm initial={company} onSaved={() => window.location.reload()} />
    {company.kind === 'brand' && <div className="card pad"><h3 className="h2">Şirketi arşivle</h3><p className="muted">Arşivlenen şirketin kutucuğu ana ekrandan kalkar; hiçbir veri silinmez ve istendiğinde geri açılabilir. Veritabanı şirket silmeyi zaten engeller.</p>
      <button className="btn danger" onClick={() => setAsk(true)}>Arşivle</button></div>}
    {ask && <Confirm title={`${company.name} arşivlensin mi?`} body="Veriler korunur, yalnız görünümden kalkar." confirmLabel="Arşivle" onClose={() => setAsk(false)} onConfirm={async () => { const { error } = await supabase.from('companies').update({ status: 'archived', archived_at: new Date().toISOString() }).eq('id', company.id); if (error) toast(error.message, true); else { toast('Arşivlendi'); nav('/'); } }} />}
  </div>;
}
