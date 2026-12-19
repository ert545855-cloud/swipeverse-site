import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

type Prefs = { theme: 'system' | 'dark' | 'light'; tile_order: string[]; hidden_tiles: string[]; notification_filters: Record<string, boolean> };
const DEF: Prefs = { theme: 'system', tile_order: [], hidden_tiles: [], notification_filters: {} };
const Ctx = createContext<{ prefs: Prefs; save: (p: Partial<Prefs>) => Promise<void> }>({ prefs: DEF, save: async () => {} });

export function applyTheme(t: Prefs['theme']) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#07070b' : '#f4f4f7');
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { member } = useAuth();
  const [prefs, setPrefs] = useState<Prefs>(() => ({ ...DEF, theme: (localStorage.getItem('vexora-theme') as Prefs['theme']) || 'system' }));
  useEffect(() => { applyTheme(prefs.theme); }, [prefs.theme]);
  useEffect(() => {
    if (!member) return;
    supabase.from('user_prefs').select('*').eq('user_id', member.user_id).maybeSingle().then(({ data }) => { if (data) setPrefs({ ...DEF, ...data }); });
  }, [member]);
  const save = useCallback(async (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p }; setPrefs(next);
    if (p.theme) localStorage.setItem('vexora-theme', p.theme);
    if (member) await supabase.from('user_prefs').upsert({ user_id: member.user_id, theme: next.theme, tile_order: next.tile_order, hidden_tiles: next.hidden_tiles, notification_filters: next.notification_filters });
  }, [prefs, member]);
  return <Ctx.Provider value={{ prefs, save }}>{children}</Ctx.Provider>;
}
export const usePrefs = () => useContext(Ctx);
