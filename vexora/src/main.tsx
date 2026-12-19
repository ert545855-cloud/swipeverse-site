import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { applyTheme } from './lib/prefs';
import './styles.css';

applyTheme((localStorage.getItem('vexora-theme') as any) || 'system');
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// PWA: çevrimdışı kabuk (veri önbelleğe alınmaz; yalnız uygulama dosyaları)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
