import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ago, dateTime } from '../lib/format';

type Toast = { id: number; text: string; bad?: boolean };
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, bad = false) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, bad }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), bad ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast${t.bad ? ' bad' : ''}`}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={wide ? { width: 'min(900px, 100%)' } : undefined}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button className="btn ghost icon-btn" onClick={onClose} aria-label="Kapat">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, body, danger, confirmLabel = 'Onayla', onConfirm, onClose }: { title: string; body: ReactNode; danger?: boolean; confirmLabel?: string; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="muted" style={{ marginBottom: 18 }}>{body}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Vazgeç</button>
        <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } finally { setBusy(false); } }}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><b>{title}</b>{children}</div>;

const ST: Record<string, [string, string]> = {
  ok: ['ok', 'Çalışıyor'], degraded: ['warn', 'Yavaş / kısmi'], error: ['bad', 'Hata'], pending_access: ['idle', 'Erişim bekliyor'], disabled: ['idle', 'Kapalı'],
};
export function StatusPill({ status, at }: { status: string; at?: string | null }) {
  const [cls, label] = ST[status] || ['idle', status];
  return <span className={`pill ${cls === 'idle' ? '' : cls}`} title={at ? `Son doğrulama: ${dateTime(at)}` : undefined}><span className={`status-dot ${cls}`} />{label}{at ? ` · ${ago(at)}` : ''}</span>;
}

// Bağlantı yoksa son doğrulanmış verinin tarihini gösterir
export function Freshness({ at, error }: { at?: string | null; error?: string | null }) {
  if (error) return <span className="pill bad" title={error}>Bağlantı hatası · son doğrulanmış veri: {at ? dateTime(at) : 'yok'}</span>;
  if (!at) return null;
  return <span className="faint">Son güncelleme: {dateTime(at)}</span>;
}

export function Loader() { return <div className="empty" aria-busy="true">Yükleniyor…</div>; }
