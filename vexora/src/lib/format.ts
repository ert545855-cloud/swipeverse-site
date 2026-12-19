const TZ = 'Europe/Istanbul';
export const money = (v: number | string | null | undefined, cur = 'TRY') =>
  v == null || v === '' ? '—' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(Number(v));
export const num = (v: number | null | undefined) => (v == null ? '—' : new Intl.NumberFormat('tr-TR').format(v));
export const date = (v: string | null | undefined) => (v ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone: TZ }).format(new Date(v)) : '—');
export const dateTime = (v: string | null | undefined) => (v ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(new Date(v)) : '—');
export function ago(v: string | null | undefined) {
  if (!v) return 'hiç';
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86400)} gün önce`;
}
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
