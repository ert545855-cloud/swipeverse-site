import { useCallback, useEffect, useState } from 'react';
import { supabase, type Row } from './supabase';

export type Company = {
  id: string; slug: string; name: string; kind: 'holding' | 'brand'; sector: string | null; logo_path: string | null;
  colors: { primary?: string; accent?: string; [k: string]: string | undefined }; domain: string | null; github_repo: string | null;
  server_ref: string | null; database_ref: string | null; modules: string[]; status: 'setup' | 'active' | 'archived'; sort: number; archived_at: string | null;
};
export type Metric = { company_id: string; source: string; metric: string; value: number | null; value_text: string | null; captured_at: string; meta: any };

export const LOGOS: Record<string, string> = {
  swipeverse: '/brand/swipeverse.png', swipeup: '/brand/swipeup.png', clubempire: '/brand/clubempire.svg', panama: '/brand/panama-logo.png', consilia: '/brand/consilia.png',
};
export const logoOf = (c: Pick<Company, 'slug' | 'logo_path'>) => c.logo_path || LOGOS[c.slug] || null;

export function useQuery<T = Row[]>(fn: () => PromiseLike<{ data: any; error: any }>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const { data: d, error: e } = await fn();
    if (e) setError(e.message); else { setError(null); setData(d as T); setAt(new Date().toISOString()); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload, at };
}

export function useCompanies() {
  return useQuery<Company[]>(() => supabase.from('companies').select('*').order('sort'), []);
}

export function useMetrics() {
  const q = useQuery<Metric[]>(() => supabase.from('metrics_latest').select('*'), []);
  const get = (companyId: string, source: string, metric: string) => q.data?.find((m) => m.company_id === companyId && m.source === source && m.metric === metric);
  return { ...q, get };
}

// Gerçek zamanlı: bildirim, onay ve ölçüm değişikliklerini dinler
export function useRealtime(tables: string[], onChange: () => void) {
  useEffect(() => {
    const ch = supabase.channel('vexora-' + tables.join('-'));
    for (const t of tables) ch.on('postgres_changes' as any, { event: '*', schema: 'vexora', table: t }, () => onChange());
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [tables.join(','), onChange]); // eslint-disable-line react-hooks/exhaustive-deps
}
