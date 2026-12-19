// Depoya gizli anahtar girmesini engeller: service_role JWT'si, sk_/ghp_/rnd_ biçimli anahtarlar, özel anahtar blokları.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const ROOTS = ['src', 'supabase', 'public', 'index.html', 'vite.config.ts'];
const BAD = [
  [/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*cm9sZSI6InNlcnZpY2Vfcm9sZS[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+/, 'Supabase service_role anahtarı'],
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'Supabase gizli anahtarı'],
  [/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}/, 'GitHub token'],
  [/rnd_[A-Za-z0-9]{20,}/, 'Render API anahtarı'],
  [/sk-or-v1-[a-f0-9]{30,}|sk-[A-Za-z0-9]{40,}/, 'Yapay zekâ API anahtarı'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'Özel anahtar'],
];
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => (f === 'node_modules' ? [] : walk(join(p, f)))) : [p]);
let bad = 0;
for (const f of ROOTS.flatMap((r) => { try { return walk(r); } catch { return []; } })) {
  if (/\.(png|jpe?g|webp|ico|woff2?)$/.test(f)) continue;
  const t = readFileSync(f, 'utf8');
  for (const [re, name] of BAD) if (re.test(t)) { console.error(`HATA: ${f} içinde ${name} var`); bad++; }
}
if (bad) process.exit(1); else console.log('Gizli anahtar bulunmadı.');
