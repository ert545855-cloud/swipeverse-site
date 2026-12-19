import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, logEvent } from './supabase';

export type Phase = 'loading' | 'signedOut' | 'setPassword' | 'mfaSetup' | 'mfaVerify' | 'claimOwner' | 'noAccess' | 'ready';
export type Role = 'owner' | 'admin' | 'manager' | 'staff' | 'viewer';
type Member = { user_id: string; display_name: string; role: Role };
type Ctx = {
  phase: Phase; session: Session | null; member: Member | null; error: string | null;
  refresh: () => Promise<void>; signOut: (scope?: 'local' | 'global' | 'others') => Promise<void>;
  isAdmin: boolean; isOwner: boolean;
};
const AuthCtx = createContext<Ctx | null>(null);

// Davet / şifre sıfırlama bağlantısıyla gelen kullanıcı önce kendi şifresini belirler.
const linkKind = () => {
  const h = new URLSearchParams(window.location.hash.slice(1));
  const q = new URLSearchParams(window.location.search);
  return h.get('type') || q.get('type');
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [member, setMember] = useState<Member | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mustSetPassword, setMustSetPassword] = useState(() => ['invite', 'recovery'].includes(linkKind() || ''));

  const refresh = useCallback(async () => {
    setError(null);
    const { data: { session: s } } = await supabase.auth.getSession();
    setSession(s);
    if (!s) { setMember(null); setPhase('signedOut'); return; }
    if (mustSetPassword) { setPhase('setPassword'); return; }
    const { data: aal, error: aalErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalErr) { setError(aalErr.message); setPhase('signedOut'); return; }
    if (aal.currentLevel !== 'aal2') {
      const { data: f } = await supabase.auth.mfa.listFactors();
      const verified = (f?.all || []).filter((x) => x.status === 'verified');
      setPhase(verified.length ? 'mfaVerify' : 'mfaSetup');
      return;
    }
    const { data: m, error: mErr } = await supabase.from('members').select('user_id, display_name, role').eq('user_id', s.user.id).eq('active', true).maybeSingle();
    if (mErr) { setError(mErr.message); setPhase('noAccess'); return; }
    if (!m) {
      // Üye değil: ilk sahip tanımlaması bekliyor olabilir (sunucu yalnız izinli e-postaya izin verir).
      setMember(null); setPhase('claimOwner'); return;
    }
    setMember(m as Member); setPhase('ready');
  }, [mustSetPassword]);

  useEffect(() => {
    refresh();
    const { data: sub } = supabase.auth.onAuthStateChange((ev) => {
      if (ev === 'PASSWORD_RECOVERY') setMustSetPassword(true);
      if (ev === 'SIGNED_OUT' || ev === 'SIGNED_IN' || ev === 'MFA_CHALLENGE_VERIFIED' || ev === 'USER_UPDATED') setTimeout(refresh, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  // Şifre belirlendiğinde bayrağı kaldır
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((ev) => { if (ev === 'USER_UPDATED' && mustSetPassword) setMustSetPassword(false); });
    return () => sub.subscription.unsubscribe();
  }, [mustSetPassword]);

  const signOut = useCallback(async (scope: 'local' | 'global' | 'others' = 'local') => {
    if (scope !== 'others') await logEvent('çıkış', { kapsam: scope });
    else await logEvent('oturumlar_kapatıldı', {});
    await supabase.auth.signOut({ scope });
    if (scope !== 'others') { setMember(null); setPhase('signedOut'); }
  }, []);

  const value = useMemo<Ctx>(() => ({
    phase, session, member, error, refresh, signOut,
    isAdmin: member?.role === 'owner' || member?.role === 'admin', isOwner: member?.role === 'owner',
  }), [phase, session, member, error, refresh, signOut]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('AuthProvider eksik');
  return c;
};
