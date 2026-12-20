// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Supabase istemcisinin MFA kısmı taklit edilir: sunucudaki faktör listesi bellekte tutulur.
const factors: { id: string; factor_type: string; status: string }[] = [];
let n = 0;
const mfa = {
  listFactors: vi.fn(async () => ({ data: { all: [...factors] }, error: null })),
  unenroll: vi.fn(async ({ factorId }: { factorId: string }) => { const i = factors.findIndex((f) => f.id === factorId); if (i >= 0) factors.splice(i, 1); return { error: null }; }),
  enroll: vi.fn(async () => { const id = `f${++n}`; factors.push({ id, factor_type: 'totp', status: 'unverified' }); return { data: { id, totp: { qr_code: `qr-${id}`, secret: `S${id}` } }, error: null }; }),
};
vi.mock('../lib/supabase', () => ({ supabase: { auth: { mfa } }, logEvent: vi.fn() }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({}) }));

const { getOrCreatePending } = await import('./AuthScreens');

beforeEach(() => { factors.length = 0; n = 0; localStorage.clear(); vi.clearAllMocks(); });

describe('iki aşamalı doğrulama kurulumu', () => {
  it('ekran yeniden açılınca aynı QR kodu ve gizli anahtarı korur', async () => {
    const a = await getOrCreatePending('u1', false);
    const b = await getOrCreatePending('u1', false);
    expect(b.p?.id).toBe(a.p?.id);
    expect(b.p?.secret).toBe(a.p?.secret);
    expect(mfa.enroll).toHaveBeenCalledTimes(1);
    expect(mfa.unenroll).not.toHaveBeenCalled();
  });
  it('istenince yeni QR kod üretir ve eskisini siler', async () => {
    const a = await getOrCreatePending('u1', false);
    const b = await getOrCreatePending('u1', true);
    expect(b.p?.id).not.toBe(a.p?.id);
    expect(factors.map((f) => f.id)).toEqual([b.p?.id]);
  });
  it('kayıtlı kurulum sunucuda yoksa yenisini açar', async () => {
    await getOrCreatePending('u1', false);
    factors.length = 0;
    const b = await getOrCreatePending('u1', false);
    expect(mfa.enroll).toHaveBeenCalledTimes(2);
    expect(factors.map((f) => f.id)).toEqual([b.p?.id]);
  });
  it('başka kullanıcının ya da süresi dolmuş kurulumunu kullanmaz', async () => {
    await getOrCreatePending('u1', false);
    const b = await getOrCreatePending('u2', false);
    expect(b.p?.uid).toBe('u2');
    const saved = JSON.parse(localStorage.getItem('vexora-mfa-kurulum')!);
    localStorage.setItem('vexora-mfa-kurulum', JSON.stringify({ ...saved, at: Date.now() - 31 * 60000 }));
    const c = await getOrCreatePending('u2', false);
    expect(c.p?.id).not.toBe(b.p?.id);
  });
  it('doğrulanmış faktöre dokunmaz', async () => {
    factors.push({ id: 'ok', factor_type: 'totp', status: 'verified' });
    await getOrCreatePending('u1', false);
    expect(factors.some((f) => f.id === 'ok')).toBe(true);
  });
});
