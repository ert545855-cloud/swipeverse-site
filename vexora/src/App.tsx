import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { PrefsProvider } from './lib/prefs';
import { ToastProvider, Loader } from './components/ui';
import { Login, SetPassword, MfaSetup, MfaVerify, ClaimOwner } from './pages/AuthScreens';

const Home = lazy(() => import('./pages/Home'));
const CompanyPage = lazy(() => import('./pages/Company'));
const Center = lazy(() => import('./pages/Center'));
const NewCompany = lazy(() => import('./pages/NewCompany'));
const Sys = { Security: lazy(() => import('./pages/System').then((m) => ({ default: m.Security }))), Members: lazy(() => import('./pages/System').then((m) => ({ default: m.Members }))), Approvals: lazy(() => import('./pages/System').then((m) => ({ default: m.Approvals }))), Notifications: lazy(() => import('./pages/System').then((m) => ({ default: m.Notifications }))), Audit: lazy(() => import('./pages/System').then((m) => ({ default: m.Audit }))) };

function Gate() {
  const { phase } = useAuth();
  if (phase === 'loading') return <div className="auth"><Loader /></div>;
  if (phase === 'signedOut') return <Login />;
  if (phase === 'setPassword') return <SetPassword />;
  if (phase === 'mfaSetup') return <MfaSetup />;
  if (phase === 'mfaVerify') return <MfaVerify />;
  if (phase === 'claimOwner' || phase === 'noAccess') return <ClaimOwner />;
  return (
    <PrefsProvider>
      <Suspense fallback={<div className="auth"><Loader /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/sirket/:slug" element={<CompanyPage />} />
          <Route path="/merkez/:kind" element={<Center />} />
          <Route path="/yeni-sirket" element={<NewCompany />} />
          <Route path="/guvenlik" element={<Sys.Security />} />
          <Route path="/uyeler" element={<Sys.Members />} />
          <Route path="/onaylar" element={<Sys.Approvals />} />
          <Route path="/bildirimler" element={<Sys.Notifications />} />
          <Route path="/kayit" element={<Sys.Audit />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </PrefsProvider>
  );
}

export default function App() {
  return <BrowserRouter><ToastProvider><AuthProvider><Gate /></AuthProvider></ToastProvider></BrowserRouter>;
}
