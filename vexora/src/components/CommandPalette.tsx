import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CENTERS } from './Shell';
import type { Company } from '../lib/data';
import { supabase } from '../lib/supabase';

type Item = { label: string; hint: string; to: string };
export function CommandPalette({ onClose, companies }: { onClose: () => void; companies: Company[] }) {
  const nav = useNavigate();
  const [q, setQ] = useState(''); const [i, setI] = useState(0);
  const [remote, setRemote] = useState<Item[]>([]);
  const base: Item[] = useMemo(() => [
    { label: 'Ana ekran', hint: 'Sayfa', to: '/' },
    ...companies.map((c) => ({ label: c.name, hint: 'Şirket', to: `/sirket/${c.slug}` })),
    ...CENTERS.map((c) => ({ label: c.label, hint: 'Merkez', to: c.to })),
    { label: 'Yeni şirket ekle', hint: 'İşlem', to: '/yeni-sirket' },
    { label: 'Onaylar', hint: 'Sistem', to: '/onaylar' }, { label: 'Bildirimler', hint: 'Sistem', to: '/bildirimler' },
    { label: 'Güvenlik ve oturumlar', hint: 'Sistem', to: '/guvenlik' }, { label: 'İşlem kaydı', hint: 'Sistem', to: '/kayit' },
  ], [companies]);
  // Görevler ve belgelerde de arar (RLS: yalnız yetkili kayıtlar)
  useEffect(() => {
    const s = q.trim(); if (s.length < 2) { setRemote([]); return; }
    const t = setTimeout(async () => {
      const like = `%${s.replace(/[%_]/g, '')}%`;
      const slug = Object.fromEntries(companies.map((c) => [c.id, c.slug]));
      const [tk, dc] = await Promise.all([
        supabase.from('tasks').select('id, title, company_id').ilike('title', like).is('archived_at', null).limit(6),
        supabase.from('documents').select('id, title, company_id').ilike('title', like).is('archived_at', null).limit(6),
      ]);
      setRemote([
        ...(tk.data || []).map((r: any) => ({ label: r.title, hint: 'Görev', to: `/merkez/proje?sirket=${slug[r.company_id]}` })),
        ...(dc.data || []).map((r: any) => ({ label: r.title, hint: 'Belge', to: `/merkez/dokuman?sirket=${slug[r.company_id]}` })),
      ]);
    }, 200);
    return () => clearTimeout(t);
  }, [q, companies]);
  const items = useMemo(() => {
    const s = q.toLocaleLowerCase('tr');
    return [...base.filter((x) => x.label.toLocaleLowerCase('tr').includes(s)), ...remote].slice(0, 30);
  }, [q, base, remote]);
  const go = (it?: Item) => { if (it) { nav(it.to); onClose(); } };
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-label="Hızlı arama">
        <input autoFocus placeholder="Şirket, merkez, görev ya da belge ara…" value={q}
          onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, items.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            if (e.key === 'Enter') go(items[i]);
          }} />
        <ul role="listbox">
          {items.map((it, k) => <li key={it.hint + it.to + it.label} role="option" aria-selected={k === i} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => go(it)}><span style={{ flex: 1 }}>{it.label}</span><span className="faint">{it.hint}</span></li>)}
          {!items.length && <li className="faint">Sonuç yok</li>}
        </ul>
      </div>
    </div>
  );
}
