// Merkezler: tüm markalar için tek yerden finans, İK, pazarlama, proje, teknoloji, doküman. Şirket seçilir; finansta konsolide görünüm var.
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Shell, CENTERS } from '../components/Shell';
import { useCompanies } from '../lib/data';
import { Loader, Empty } from '../components/ui';
import { Finance, FinanceSummary, HR, Marketing, Projects, Documents } from '../modules/business';
import { Tech } from '../modules/tech';
import Assistant from './Assistant';
import Reports from './Reports';

export default function Center() {
  const { kind = 'finans' } = useParams();
  const [sp, setSp] = useSearchParams();
  const { data } = useCompanies();
  const meta = CENTERS.find((c) => c.to.endsWith('/' + kind));
  const list = (data || []).filter((c) => c.status !== 'archived');
  const holding = list.find((c) => c.kind === 'holding');
  const sel = sp.get('sirket') || (kind === 'finans' ? 'tumu' : holding?.slug || list[0]?.slug);
  const company = list.find((c) => c.slug === sel);
  useEffect(() => { window.scrollTo(0, 0); }, [kind]);
  if (kind === 'asistan') return <Shell title="Yapay zekâ merkezi"><Assistant companies={list} /></Shell>;
  if (kind === 'rapor') return <Shell title="Raporlama merkezi"><Reports companies={list} /></Shell>;
  if (!data) return <Shell title={meta?.label || ''}><Loader /></Shell>;
  const picker = (
    <select className="input" style={{ height: 34, width: 'auto' }} value={sel} onChange={(e) => setSp({ sirket: e.target.value })} aria-label="Şirket seç">
      {kind === 'finans' && <option value="tumu">Tüm markalar (konsolide)</option>}
      {list.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
    </select>
  );
  let body;
  if (kind === 'finans' && sel === 'tumu') body = <FinanceSummary companies={list} />;
  else if (!company) body = <Empty title="Şirket seç" />;
  else if (kind === 'finans') body = <Finance company={company} />;
  else if (kind === 'ik') body = <HR company={company} />;
  else if (kind === 'pazarlama') body = <Marketing company={company} />;
  else if (kind === 'proje') body = <Projects company={company} />;
  else if (kind === 'teknoloji') body = <Tech company={company.kind === 'holding' ? undefined : company} />;
  else if (kind === 'dokuman') body = <Documents company={company} />;
  else body = <Empty title="Bilinmeyen merkez" />;
  return <Shell title={meta?.label || ''} actions={picker}><div key={sel + kind}>{body}</div></Shell>;
}
