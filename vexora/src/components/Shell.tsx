import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useCompanies, logoOf } from '../lib/data';
import { CommandPalette } from './CommandPalette';
import { supabase } from '../lib/supabase';
import { APP_NAME } from '../config';

export const CENTERS: { to: string; label: string; icon: string }[] = [
  { to: '/merkez/finans', label: 'Finans merkezi', icon: '₺' },
  { to: '/merkez/ik', label: 'İnsan kaynakları', icon: '◎' },
  { to: '/merkez/pazarlama', label: 'Pazarlama merkezi', icon: '✦' },
  { to: '/merkez/proje', label: 'Proje yönetimi', icon: '▦' },
  { to: '/merkez/teknoloji', label: 'Teknoloji merkezi', icon: '⌘' },
  { to: '/merkez/dokuman', label: 'Doküman merkezi', icon: '❏' },
  { to: '/merkez/asistan', label: 'Yapay zekâ merkezi', icon: '✺' },
  { to: '/merkez/rapor', label: 'Raporlama merkezi', icon: '◔' },
];

export function Shell({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const { member, signOut, isOwner } = useAuth();
  const { data: companies } = useCompanies();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [unread, setUnread] = useState(0);
  const [pending, setPending] = useState(0);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((x) => !x); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null).then(({ count }) => setUnread(count || 0));
    supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending').then(({ count }) => setPending(count || 0));
  }, [loc.pathname]);
  const brands = (companies || []).filter((c) => c.kind === 'brand' && c.status !== 'archived');
  return (
    <div className="shell">
      <aside className={`side${open ? ' open' : ''}`} aria-label="Ana menü">
        <div className="brand"><div className="brand-mark" /><div><b>{APP_NAME.split(' ')[0]}</b><small>PRIVATE · VEXORA</small></div></div>
        <NavLink to="/" end className="nav">⌂ Ana ekran</NavLink>
        <button className="nav" style={{ border: 0, background: 'transparent', textAlign: 'left', cursor: 'pointer' }} onClick={() => setPalette(true)}>⌕ Hızlı arama <kbd style={{ marginLeft: 'auto' }}>⌘K</kbd></button>
        <div className="nav-group">Şirketler</div>
        {brands.map((c) => (
          <NavLink key={c.id} to={`/sirket/${c.slug}`} className="nav">
            {logoOf(c) ? <img src={logoOf(c)!} alt="" /> : <span className="dot" style={{ background: c.colors.accent }} />}{c.name}
          </NavLink>
        ))}
        <div className="nav-group">Merkezler</div>
        {CENTERS.map((c) => <NavLink key={c.to} to={c.to} className="nav"><span style={{ width: 18, textAlign: 'center' }}>{c.icon}</span>{c.label}</NavLink>)}
        <div className="nav-group">Sistem</div>
        <NavLink to="/bildirimler" className="nav">🔔 Bildirimler {unread > 0 && <span className="pill bad" style={{ marginLeft: 'auto' }}>{unread}</span>}</NavLink>
        <NavLink to="/onaylar" className="nav">✓ Onaylar {pending > 0 && <span className="pill warn" style={{ marginLeft: 'auto' }}>{pending}</span>}</NavLink>
        <NavLink to="/guvenlik" className="nav">🔒 Güvenlik ve oturumlar</NavLink>
        {isOwner && <NavLink to="/uyeler" className="nav">👥 Üyeler ve yetkiler</NavLink>}
        <NavLink to="/kayit" className="nav">≡ İşlem kaydı</NavLink>
        <div style={{ flex: 1 }} />
        <div className="faint" style={{ padding: '8px 10px' }}>{member?.display_name} · {member?.role === 'owner' ? 'Sahip' : member?.role}</div>
        <button className="btn sm" onClick={() => signOut()}>Çıkış yap</button>
      </aside>
      <main className="main">
        <header className="top">
          <button className="btn icon-btn mobile-bar" aria-label="Menüyü aç" onClick={() => setOpen((x) => !x)}>☰</button>
          <h1>{title}</h1>
          <div className="spacer" />
          {actions}
          <button className="btn sm" onClick={() => setPalette(true)} aria-label="Hızlı arama">⌕</button>
        </header>
        <div className="content">{children}</div>
      </main>
      {palette && <CommandPalette onClose={() => setPalette(false)} companies={companies || []} />}
    </div>
  );
}
