import { useState } from 'react';
import { supabase, type Row } from '../lib/supabase';
import { useToast } from '../components/ui';
import type { Company } from '../lib/data';

type Msg = { role: 'user' | 'assistant'; content: string; tasks?: Row[]; model?: string };
export default function Assistant({ companies }: { companies: Company[] }) {
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[]>([]); const [q, setQ] = useState(''); const [co, setCo] = useState(''); const [busy, setBusy] = useState(false);
  const ask = async (question: string) => {
    if (busy) return; setBusy(true);
    const next: Msg[] = [...msgs, { role: 'user', content: question || 'Günlük yönetici özeti' }]; setMsgs(next); setQ('');
    const { data, error } = await supabase.functions.invoke('vexora-assistant', { body: { question, company: co || null, history: msgs.map(({ role, content }) => ({ role, content })) } });
    setBusy(false);
    if (error) { let m = error.message; try { m = (await (error as any).context.json()).error || m; } catch { /* */ } setMsgs([...next, { role: 'assistant', content: `Asistan şu an yanıt veremedi: ${m}` }]); return; }
    setMsgs([...next, { role: 'assistant', content: data.text, tasks: data.tasks, model: data.model }]);
  };
  const addTask = async (t: Row) => {
    const c = companies.find((x) => x.slug === t.sirket) || companies.find((x) => x.kind === 'holding');
    if (!c) return;
    const { error } = await supabase.from('tasks').insert({ company_id: c.id, title: String(t.baslik).slice(0, 200), priority: ['low', 'normal', 'high', 'urgent'].includes(t.oncelik) ? t.oncelik : 'normal', due_date: /^\d{4}-\d{2}-\d{2}$/.test(t.son_tarih || '') ? t.son_tarih : null, description: 'Yapay zekâ asistanının önerisi.' });
    if (error) toast(error.message, true); else toast(`${c.name} için görev eklendi`);
  };
  const quick = ['Günlük yönetici özetini hazırla', 'SwipeUp kullanıcı artışını analiz et', 'Bu ayın finans durumunu yorumla', 'Sunucu ve uygulama sorunlarını raporla', 'PANAMA için ilk koleksiyon fikirleri üret', 'Pazarlama önerileri hazırla'];
  return (
    <div className="grid" style={{ maxWidth: 980 }}>
      <div className="banner info">Asistan yalnız senin yetkin olan verileri okur (veritabanı kuralları asistan için de geçerli). Hiçbir şeyi kendisi değiştirmez: görev önerir, sen eklersen eklenir. Para harcama, canlı dağıtım ve silme işlemleri asistana kapalıdır.</div>
      <div className="row">{quick.map((x) => <button key={x} className="btn sm" disabled={busy} onClick={() => ask(x)}>{x}</button>)}</div>
      <div className="card pad chat" aria-live="polite">
        {!msgs.length && <div className="faint">Bir soru yaz ya da yukarıdaki hazır isteklerden birini seç.</div>}
        {msgs.map((m, i) => <div key={i} className={`msg ${m.role === 'user' ? 'me' : 'ai'}`}>{m.content}
          {m.tasks && m.tasks.length > 0 && <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>{m.tasks.map((t, k) => <div key={k} className="row"><span style={{ flex: 1 }}>• {t.baslik} <span className="faint">{t.sirket}</span></span><button className="btn sm" onClick={() => addTask(t)}>Görev olarak ekle</button></div>)}</div>}
          {m.model && <div className="faint" style={{ marginTop: 6 }}>Model: {m.model}</div>}</div>)}
        {busy && <div className="msg ai">Düşünüyor…</div>}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <select className="input" style={{ width: 'auto' }} value={co} onChange={(e) => setCo(e.target.value)} aria-label="Marka"><option value="">Tüm markalar</option>{companies.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</select>
        <input className="input" style={{ flex: 1 }} placeholder="Asistana sor…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" disabled={busy || !q.trim()}>Gönder</button>
      </form>
    </div>
  );
}
