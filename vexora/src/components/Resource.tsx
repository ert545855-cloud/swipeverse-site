// Genel kayıt yönetimi bileşeni: listeleme, arama, ekleme, düzenleme, arşivleme, Excel/PDF dışa aktarma.
// Veri doğrudan Supabase'e gider; yetkiyi sunucudaki RLS politikaları belirler (istemci yalnız arayüzdür).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase, type Row } from '../lib/supabase';
import { Confirm, Empty, Loader, Modal, useToast } from './ui';
import { date, dateTime, money } from '../lib/format';
import { exportExcel, exportPdf } from '../lib/export';

export type Field = {
  key: string; label: string;
  type?: 'text' | 'textarea' | 'number' | 'money' | 'date' | 'datetime' | 'select' | 'bool' | 'ref' | 'email' | 'url';
  options?: [string, string][];
  ref?: { table: string; label: string; filter?: Record<string, string> };
  required?: boolean; list?: boolean; form?: boolean; placeholder?: string; full?: boolean; currencyKey?: string; help?: string;
};
export type ResourceProps = {
  table: string; title: string; companyId: string; fields: Field[];
  order?: { column: string; ascending?: boolean }; emptyText?: string; defaults?: Row; readOnly?: boolean;
  extraActions?: (row: Row, reload: () => void) => ReactNode;
  filter?: Record<string, string | null>;
  onSaved?: (row: Row) => void;
};

const optLabel = (f: Field, v: any) => f.options?.find((o) => o[0] === v)?.[1] ?? v;

export function display(f: Field, row: Row, refs: Record<string, Record<string, string>>) {
  const v = row[f.key];
  if (v == null || v === '') return <span className="faint">—</span>;
  switch (f.type) {
    case 'money': return money(v, row[f.currencyKey || 'currency'] || 'TRY');
    case 'date': return date(v);
    case 'datetime': return dateTime(v);
    case 'bool': return v ? 'Evet' : 'Hayır';
    case 'select': return <span className="pill">{optLabel(f, v)}</span>;
    case 'ref': return refs[f.key]?.[v] ?? <span className="faint">—</span>;
    case 'url': return <a href={v} target="_blank" rel="noopener noreferrer">{String(v).replace(/^https?:\/\//, '').slice(0, 40)}</a>;
    default: return String(v);
  }
}

export function Resource(p: ResourceProps) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Row | null>(null);
  const [archive, setArchive] = useState<Row | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [refs, setRefs] = useState<Record<string, Record<string, string>>>({});
  const filterKey = JSON.stringify(p.filter || {});

  const load = useCallback(async () => {
    setErr(null);
    let qb = supabase.from(p.table).select('*').eq('company_id', p.companyId);
    for (const [k, v] of Object.entries(p.filter || {})) qb = v === null ? qb.is(k, null) : qb.eq(k, v);
    qb = showArchived ? qb.not('archived_at', 'is', null) : qb.is('archived_at', null);
    const o = p.order || { column: 'created_at', ascending: false };
    const { data, error } = await qb.order(o.column, { ascending: !!o.ascending }).limit(1000);
    if (error) { setErr(error.message); setRows([]); return; }
    setRows(data || []);
  }, [p.table, p.companyId, showArchived, filterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    (async () => {
      const out: Record<string, Record<string, string>> = {};
      for (const f of p.fields.filter((x) => x.type === 'ref' && x.ref)) {
        let qb = supabase.from(f.ref!.table).select(`id, ${f.ref!.label}`).eq('company_id', p.companyId).is('archived_at', null);
        for (const [k, v] of Object.entries(f.ref!.filter || {})) qb = qb.eq(k, v);
        const { data } = await qb.limit(1000);
        out[f.key] = Object.fromEntries((data || []).map((r: Row) => [r.id, r[f.ref!.label]]));
      }
      setRefs(out);
    })();
  }, [p.companyId, p.fields]);

  const listFields = p.fields.filter((f) => f.list !== false);
  const filtered = useMemo(() => {
    if (!rows) return null;
    const s = q.trim().toLocaleLowerCase('tr');
    if (!s) return rows;
    return rows.filter((r) => listFields.some((f) => String(f.type === 'ref' ? refs[f.key]?.[r[f.key]] ?? '' : optLabel(f, r[f.key]) ?? '').toLocaleLowerCase('tr').includes(s)));
  }, [rows, q, refs]); // eslint-disable-line react-hooks/exhaustive-deps

  const asText = (f: Field, r: Row) => {
    const v = r[f.key];
    if (v == null) return '';
    if (f.type === 'ref') return refs[f.key]?.[v] ?? '';
    if (f.type === 'select') return optLabel(f, v);
    if (f.type === 'date') return date(v);
    if (f.type === 'datetime') return dateTime(v);
    if (f.type === 'bool') return v ? 'Evet' : 'Hayır';
    return v;
  };
  const doExport = async (kind: 'xlsx' | 'pdf') => {
    const data = (filtered || []).map((r) => Object.fromEntries(listFields.map((f) => [f.label, f.type === 'money' || f.type === 'number' ? (r[f.key] == null ? '' : Number(r[f.key])) : asText(f, r)])));
    if (kind === 'xlsx') await exportExcel(p.title, data); else await exportPdf(p.title, data);
    await supabase.rpc('log_event', { p_action: 'dışa_aktarım', p_detail: { tablo: p.table, bicim: kind, satir: data.length } });
  };

  return (
    <div className="card pad">
      <div className="row" style={{ marginBottom: 14 }}>
        <h3 className="h2" style={{ margin: 0, flex: 1 }}>{p.title}</h3>
        <input className="input" style={{ maxWidth: 240, height: 36 }} placeholder="Ara…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`${p.title} içinde ara`} />
        <button className="btn sm" onClick={() => setShowArchived((x) => !x)}>{showArchived ? 'Etkin kayıtlar' : 'Arşiv'}</button>
        <button className="btn sm" onClick={() => doExport('xlsx')} disabled={!filtered?.length}>Excel</button>
        <button className="btn sm" onClick={() => doExport('pdf')} disabled={!filtered?.length}>PDF</button>
        {!p.readOnly && !showArchived && <button className="btn sm primary" onClick={() => setEdit({ ...(p.defaults || {}) })}>Ekle</button>}
      </div>
      {err && <div className="banner bad">Kayıtlar yüklenemedi: {err}</div>}
      {filtered == null ? <Loader /> : !filtered.length ? <Empty title={showArchived ? 'Arşivde kayıt yok' : 'Henüz kayıt yok'}>{p.emptyText}</Empty> : (
        <div className="table-wrap">
          <table className="t">
            <thead><tr>{listFields.map((f) => <th key={f.key} className={f.type === 'money' || f.type === 'number' ? 'num' : ''}>{f.label}</th>)}<th /></tr></thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  {listFields.map((f) => <td key={f.key} className={f.type === 'money' || f.type === 'number' ? 'num' : ''}>{display(f, r, refs)}</td>)}
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {p.extraActions?.(r, load)}
                    {!p.readOnly && !r.archived_at && <button className="btn sm ghost" onClick={() => setEdit(r)}>Düzenle</button>}
                    {!p.readOnly && !r.archived_at && <button className="btn sm ghost" onClick={() => setArchive(r)}>Arşivle</button>}
                    {!p.readOnly && r.archived_at && <button className="btn sm ghost" onClick={async () => { const { error } = await supabase.from(p.table).update({ archived_at: null }).eq('id', r.id); if (error) toast(error.message, true); else { toast('Arşivden çıkarıldı'); load(); } }}>Geri al</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <EditForm {...p} row={edit} refs={refs} onClose={() => setEdit(null)} onSaved={(r) => { setEdit(null); load(); p.onSaved?.(r); }} />}
      {archive && <Confirm title="Arşivlensin mi?" body="Kayıt silinmez; arşive taşınır ve istediğin zaman geri alınabilir." confirmLabel="Arşivle" onClose={() => setArchive(null)}
        onConfirm={async () => { const { error } = await supabase.from(p.table).update({ archived_at: new Date().toISOString() }).eq('id', archive.id); if (error) toast(error.message, true); else { toast('Arşivlendi'); load(); } }} />}
    </div>
  );
}

function EditForm(p: ResourceProps & { row: Row; refs: Record<string, Record<string, string>>; onClose: () => void; onSaved: (r: Row) => void }) {
  const toast = useToast();
  const [v, setV] = useState<Row>(p.row);
  const [busy, setBusy] = useState(false);
  const formFields = p.fields.filter((f) => f.form !== false);
  const set = (k: string, val: any) => setV((x) => ({ ...x, [k]: val }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const payload: Row = {};
    for (const f of formFields) {
      let val = v[f.key];
      if (val === '' || val === undefined) val = null;
      if (val != null && (f.type === 'number' || f.type === 'money')) val = Number(String(val).replace(',', '.'));
      if (val != null && f.type === 'datetime') val = new Date(val).toISOString();
      payload[f.key] = val;
    }
    for (const [k, val] of Object.entries(p.defaults || {})) if (payload[k] == null && !(k in payload)) payload[k] = val;
    for (const [k, val] of Object.entries(p.filter || {})) payload[k] = val;
    const q = p.row.id ? supabase.from(p.table).update(payload).eq('id', p.row.id).select().single() : supabase.from(p.table).insert({ ...payload, company_id: p.companyId }).select().single();
    const { data, error } = await q;
    setBusy(false);
    if (error) { toast(error.message, true); return; }
    toast('Kaydedildi'); p.onSaved(data as Row);
  };
  return (
    <Modal title={`${p.row.id ? 'Düzenle' : 'Yeni'}: ${p.title}`} onClose={p.onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          {formFields.map((f) => (
            <div key={f.key} className={`field${f.full || f.type === 'textarea' ? ' full' : ''}`}>
              <label htmlFor={`f-${f.key}`}>{f.label}{f.required ? ' *' : ''}</label>
              <Input f={f} value={v[f.key]} onChange={(x) => set(f.key, x)} refs={p.refs[f.key]} />
              {f.help && <span className="faint">{f.help}</span>}
            </div>
          ))}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" className="btn" onClick={p.onClose}>Vazgeç</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </form>
    </Modal>
  );
}

function Input({ f, value, onChange, refs }: { f: Field; value: any; onChange: (v: any) => void; refs?: Record<string, string> }) {
  const common = { id: `f-${f.key}`, className: 'input', required: f.required, placeholder: f.placeholder };
  if (f.type === 'textarea') return <textarea {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === 'select') return <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">Seç…</option>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  if (f.type === 'ref') return <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{Object.entries(refs || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  if (f.type === 'bool') return <select {...common} value={value == null ? '' : value ? '1' : '0'} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === '1')}><option value="">—</option><option value="1">Evet</option><option value="0">Hayır</option></select>;
  if (f.type === 'datetime') return <input {...common} type="datetime-local" value={value ? new Date(new Date(value).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} onChange={(e) => onChange(e.target.value)} />;
  const t = f.type === 'money' || f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text';
  return <input {...common} type={t} step={f.type === 'money' ? '0.01' : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
}
