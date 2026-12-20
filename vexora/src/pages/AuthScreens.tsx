import { useEffect, useState, type ReactNode } from 'react';
import { supabase, logEvent } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { APP_NAME } from '../config';

function Card({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand" style={{ padding: 0 }}><div className="brand-mark" /><div><b>{APP_NAME}</b><small>VEXORA</small></div></div>
        <h1>{title}</h1>
        {sub && <p className="muted" style={{ margin: 0 }}>{sub}</p>}
        {children}
      </div>
    </div>
  );
}
const Err = ({ msg }: { msg: string | null }) => (msg ? <div className="banner bad" role="alert" style={{ margin: 0 }}>{msg}</div> : null);

// İstemci tarafı yavaşlatma: art arda hatalı denemelerde bekleme süresi artar (sunucu tarafında Supabase'in kendi sınırları da var).
const LOCK_KEY = 'vexora-login-fails';
const fails = () => { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || '{"n":0,"at":0}'); } catch { return { n: 0, at: 0 }; } };
const waitMs = () => { const f = fails(); if (f.n < 3) return 0; const ms = Math.min(2 ** (f.n - 2) * 15000, 15 * 60000); return Math.max(0, f.at + ms - Date.now()); };

const trMsg = (m: string) => {
  if (/Invalid login credentials/i.test(m)) return 'E-posta veya şifre hatalı.';
  if (/rate limit|too many/i.test(m)) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.';
  if (/Email not confirmed/i.test(m)) return 'E-posta adresi henüz doğrulanmamış.';
  if (/Signups not allowed|signup/i.test(m)) return 'Bu sistemde kayıt kapalıdır.';
  if (/Invalid TOTP|invalid code|Invalid MFA/i.test(m)) return 'Kod hatalı ya da süresi geçti.';
  return m;
};

export function Login() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(waitMs());
  useEffect(() => { if (!left) return; const t = setInterval(() => setLeft(waitMs()), 1000); return () => clearInterval(t); }, [left]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (waitMs()) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) { const f = fails(); localStorage.setItem(LOCK_KEY, JSON.stringify({ n: f.n + 1, at: Date.now() })); setLeft(waitMs()); setErr(trMsg(error.message)); return; }
    localStorage.removeItem(LOCK_KEY);
    await logEvent('giriş', { adim: 'şifre' });
  };
  return (
    <Card title="Yönetim merkezine giriş" sub="Yalnız önceden yetkilendirilmiş hesaplar girebilir. Kayıt kapalıdır.">
      <form onSubmit={submit} autoComplete="on">
        <div className="field"><label htmlFor="email">E-posta</label><input id="email" className="input" type="email" autoComplete="username webauthn" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="pw">Şifre</label><input id="pw" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <Err msg={err} />
        {left > 0 && <div className="banner warn" style={{ margin: 0 }}>Güvenlik için {Math.ceil(left / 1000)} saniye bekle.</div>}
        <button className="btn primary" disabled={busy || left > 0}>{busy ? 'Kontrol ediliyor…' : 'Devam et'}</button>
        <button type="button" className="btn ghost" onClick={async () => {
          if (!email.trim()) { setErr('Önce e-posta adresini yaz.'); return; }
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' });
          setErr(error ? trMsg(error.message) : null); if (!error) alert('Bu adres kayıtlıysa şifre sıfırlama bağlantısı gönderildi.');
        }}>Şifremi unuttum</button>
      </form>
    </Card>
  );
}

export function SetPassword() {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const strong = pw.length >= 14 && /[a-zğüşöçı]/.test(pw) && /[A-ZĞÜŞÖÇİ]/.test(pw) && /\d/.test(pw);
  return (
    <Card title="Şifreni belirle" sub="En az 14 karakter; büyük harf, küçük harf ve rakam içersin. Şifreyi yalnız sen bilirsin.">
      <form onSubmit={async (e) => {
        e.preventDefault(); if (!strong) { setErr('Şifre yeterince güçlü değil.'); return; } if (pw !== pw2) { setErr('Şifreler aynı değil.'); return; }
        setBusy(true); const { error } = await supabase.auth.updateUser({ password: pw }); setBusy(false);
        if (error) setErr(trMsg(error.message)); else { window.history.replaceState(null, '', '/'); }
      }}>
        <div className="field"><label htmlFor="np">Yeni şifre</label><input id="np" className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <div className="field"><label htmlFor="np2">Tekrar</label><input id="np2" className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
        <span className={`pill ${strong ? 'ok' : ''}`}>{strong ? 'Güçlü şifre' : 'Şifre koşulları sağlanmadı'}</span>
        <Err msg={err} />
        <button className="btn primary" disabled={busy}>Kaydet</button>
      </form>
    </Card>
  );
}

// Kurulum sırasında aynı QR kodu korunur: sayfa yenilense, sekme arka plana gidip geri gelse ya da ekran yeniden
// açılsa ya da davet bağlantısı yeni sekmede açılsa bile yeni gizli anahtar üretilmez. (Önceki sürüm her açılışta yeni
// anahtar üretiyordu; doğrulayıcı uygulamada taranmış eski QR'ın kodları bu yüzden reddediliyordu.) Kayıt bu tarayıcıda
// en çok 30 dakika tutulur; doğrulanınca, çıkışta ya da süre dolunca silinir.
type Pending = { uid: string; id: string; qr: string; secret: string; at: number };
const PENDING_KEY = 'vexora-mfa-kurulum';
const PENDING_TTL = 30 * 60000;
const readPending = (uid: string): Pending | null => {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    if (p && p.uid === uid && Date.now() - p.at < PENDING_TTL) return p;
    localStorage.removeItem(PENDING_KEY); return null;
  } catch { return null; }
};
let enrolling: Promise<Pending | null> | null = null; // aynı anda iki kurulum açılmasın

export async function getOrCreatePending(uid: string, fresh: boolean): Promise<{ p: Pending | null; error?: string }> {
  const { data } = await supabase.auth.mfa.listFactors();
  const unverified = (data?.all || []).filter((x) => x.factor_type === 'totp' && x.status !== 'verified');
  const saved = fresh ? null : readPending(uid);
  if (saved && unverified.some((x) => x.id === saved.id)) {
    // Kayıtlı kurulum hâlâ geçerli: başka yarım kurulumlar varsa temizle, bunu koru.
    for (const x of unverified) if (x.id !== saved.id) await supabase.auth.mfa.unenroll({ factorId: x.id });
    return { p: saved };
  }
  for (const x of unverified) await supabase.auth.mfa.unenroll({ factorId: x.id });
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const { data: en, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `VEXORA ${stamp}`, issuer: 'SWIPEVERSE PRIVATE' });
  if (error || !en) return { p: null, error: error?.message || 'Kurulum başlatılamadı.' };
  const p: Pending = { uid, id: en.id, qr: en.totp.qr_code, secret: en.totp.secret, at: Date.now() };
  localStorage.setItem(PENDING_KEY, JSON.stringify(p));
  return { p };
}

export function MfaSetup() {
  const { signOut, refresh, session } = useAuth();
  const uid = session?.user.id || '';
  const [f, setF] = useState<Pending | null>(null);
  const [code, setCode] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0);
  const load = async (fresh: boolean) => {
    if (!uid) return;
    setErr(null); setF(null); setCode(''); setWrong(0);
    if (!enrolling) enrolling = getOrCreatePending(uid, fresh).then((r) => { if (r.error) setErr(trMsg(r.error)); return r.p; }).finally(() => { enrolling = null; });
    const p = await enrolling;
    if (p) setF(p);
  };
  useEffect(() => { load(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [uid]);
  return (
    <Card title="İki aşamalı doğrulamayı kur" sub="Zorunludur. Google Authenticator, Microsoft Authenticator, 1Password, Authy ya da Apple Parolalar ile bu QR kodu tara, sonra uygulamanın gösterdiği 6 haneli kodu yaz.">
      <form onSubmit={async (e) => {
        e.preventDefault(); if (!f) return; setBusy(true); setErr(null);
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.replace(/\D/g, '') });
        setBusy(false);
        if (error) { setWrong((n) => n + 1); setErr(trMsg(error.message)); await logEvent('mfa_başarısız', { adim: 'kurulum' }); return; }
        localStorage.removeItem(PENDING_KEY);
        await logEvent('mfa_kuruldu', { tur: 'totp' }); refresh();
      }}>
        {f ? <>
          <div className="qr"><img src={f.qr} alt="Doğrulama uygulaması için QR kod" /></div>
          <div className="faint">Tarayamazsan bu anahtarı elle gir:</div><div className="code">{f.secret}</div>
          <div className="faint">Uygulamada daha önce eklenmiş “SWIPEVERSE PRIVATE” kayıtları varsa sil; yalnız bu QR koddan gelen kod çalışır.</div>
        </> : !err && <div className="faint">Hazırlanıyor…</div>}
        <div className="field"><label htmlFor="otp">6 haneli kod</label><input id="otp" className="input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required value={code} onChange={(e) => setCode(e.target.value)} /></div>
        <Err msg={err} />
        {wrong >= 2 && <div className="faint">Kod tutmuyorsa: telefonunun saati otomatik ayarlı olmalı ve uygulamadaki kayıt bu ekrandaki QR koddan eklenmiş olmalı.</div>}
        <button className="btn primary" disabled={busy || !f}>Doğrula ve etkinleştir</button>
        <button type="button" className="btn" disabled={busy} onClick={() => load(true)}>Yeni QR kod oluştur</button>
        <button type="button" className="btn ghost" onClick={() => { localStorage.removeItem(PENDING_KEY); signOut(); }}>Çıkış yap</button>
      </form>
    </Card>
  );
}

export function MfaVerify() {
  const { signOut, refresh } = useAuth();
  const [factors, setFactors] = useState<{ id: string; factor_type: string; friendly_name?: string }[]>([]);
  const [code, setCode] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.auth.mfa.listFactors().then(({ data }) => setFactors((data?.all || []).filter((x) => x.status === 'verified') as any)); }, []);
  const totp = factors.find((x) => x.factor_type === 'totp');
  const passkey = factors.find((x) => x.factor_type === 'webauthn');
  const verifyPasskey = async () => {
    if (!passkey) return; setBusy(true); setErr(null);
    const { error } = await (supabase.auth.mfa as any).webauthn.authenticate({ factorId: passkey.id });
    setBusy(false);
    if (error) { setErr(trMsg(error.message)); await logEvent('mfa_başarısız', { tur: 'passkey' }); return; }
    await logEvent('mfa_doğrulandı', { tur: 'passkey' }); refresh();
  };
  return (
    <Card title="Kimliğini doğrula" sub="Doğrulama uygulamandaki 6 haneli kodu yaz ya da passkey kullan.">
      <form onSubmit={async (e) => {
        e.preventDefault(); if (!totp) return; setBusy(true); setErr(null);
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: code.replace(/\s/g, '') });
        setBusy(false);
        if (error) { setErr(trMsg(error.message)); await logEvent('mfa_başarısız', { tur: 'totp' }); return; }
        await logEvent('mfa_doğrulandı', { tur: 'totp' }); refresh();
      }}>
        {totp && <div className="field"><label htmlFor="otp2">6 haneli kod</label><input id="otp2" className="input" inputMode="numeric" autoComplete="one-time-code" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} /></div>}
        <Err msg={err} />
        {totp && <button className="btn primary" disabled={busy}>Doğrula</button>}
        {passkey && <button type="button" className="btn" disabled={busy} onClick={verifyPasskey}>Passkey ile doğrula</button>}
        <button type="button" className="btn ghost" onClick={() => signOut()}>Çıkış yap</button>
      </form>
    </Card>
  );
}

export function ClaimOwner() {
  const { signOut, refresh, session } = useAuth();
  const [name, setName] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  return (
    <Card title="Erişim yetkisi bulunamadı" sub={<>Bu hesap ({session?.user.email}) henüz VEXORA üyesi değil. Sistem ilk kez kuruluyorsa ve bu hesap ilk sahip olarak yetkilendirildiyse aşağıdan tamamlayabilirsin.</>}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        const { error } = await supabase.rpc('claim_first_owner', { p_display_name: name });
        setBusy(false); if (error) setErr(error.message); else refresh();
      }}>
        <div className="field"><label htmlFor="dn">Görünen ad</label><input id="dn" className="input" required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <Err msg={err} />
        <button className="btn primary" disabled={busy}>Sahip hesabını tamamla</button>
        <button type="button" className="btn ghost" onClick={() => signOut()}>Çıkış yap</button>
      </form>
    </Card>
  );
}
