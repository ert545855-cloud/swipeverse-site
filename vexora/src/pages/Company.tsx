import { useMemo, useState, type JSX } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { useCompanies, logoOf, type Company } from '../lib/data';
import { Loader, Empty } from '../components/ui';
import { Tabs, Finance, HR, Marketing, Projects, Documents } from '../modules/business';
import { SwipeUp, ClubEmpire, Panama, Consilia } from '../modules/brands';
import { Tech } from '../modules/tech';
import { CompanySettings } from './NewCompany';
import { useAuth } from '../lib/auth';

export const MODULES: Record<string, [string, (p: { company: Company }) => JSX.Element]> = {
  swipeup: ['SwipeUp yönetimi', SwipeUp], oyun: ['Oyun yönetimi', ClubEmpire], panama: ['PANAMA', Panama], consilia: ['Consilia yönetimi', Consilia],
  finans: ['Finans', Finance], ik: ['İnsan kaynakları', HR], pazarlama: ['Pazarlama', Marketing], proje: ['Proje ve görevler', Projects],
  teknoloji: ['Teknoloji', (p) => <Tech company={p.company} />], dokuman: ['Dokümanlar', Documents],
};

export default function CompanyPage() {
  const { slug } = useParams();
  const { data } = useCompanies();
  const { isAdmin } = useAuth();
  const company = data?.find((c) => c.slug === slug);
  const tabs = useMemo(() => (company ? [...company.modules.filter((m) => MODULES[m]).map((m) => [m, MODULES[m][0]] as [string, string]), ...(isAdmin ? [['ayar', 'Şirket ayarları'] as [string, string]] : [])] : []), [company, isAdmin]);
  const [tab, setTab] = useState<string | null>(null);
  if (!data) return <Shell title="…"><Loader /></Shell>;
  if (!company) return <Shell title="Bulunamadı"><Empty title="Şirket bulunamadı ya da erişim yetkin yok"><Link to="/">Ana ekrana dön</Link></Empty></Shell>;
  const active = tab && tabs.find((t) => t[0] === tab) ? tab : tabs[0]?.[0];
  const Mod = active && active !== 'ayar' ? MODULES[active][1] : null;
  return (
    <Shell title={company.name}>
      <div className={company.slug === 'panama' ? 'theme-panama' : ''} style={{ ['--accent' as any]: company.slug === 'panama' ? '#c9a55a' : company.colors.accent }}>
        <div className="company-hero">
          {logoOf(company) && <img src={logoOf(company)!} alt={`${company.name} logosu`} />}
          <div style={{ flex: 1 }}><h2>{company.name}</h2><div className="muted">{company.sector}{company.domain ? ` · ${company.domain}` : ''}</div></div>
          <span className={`pill ${company.status === 'active' ? 'ok' : company.status === 'setup' ? 'warn' : ''}`}>{company.status === 'active' ? 'Aktif' : company.status === 'setup' ? 'Kuruluş modu' : 'Arşivde'}</span>
        </div>
        <Tabs tabs={tabs} value={active || ''} onChange={setTab} />
        {active === 'ayar' ? <CompanySettings company={company} /> : Mod ? <Mod company={company} /> : <Empty title="Modül seçilmemiş" />}
      </div>
    </Shell>
  );
}
