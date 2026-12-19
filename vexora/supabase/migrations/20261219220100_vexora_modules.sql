-- VEXORA modülleri: proje/iş, finans, İK, pazarlama, doküman, PANAMA.
-- Hepsi company_id ile şirkete bağlı; RLS can_read/can_write ile; her değişiklik denetim kaydına düşer; silme yerine arşiv.

create or replace function vexora.approvals_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and (new.id, new.company_id, new.kind, new.title, new.payload, new.requested_by, new.requested_at, new.result)
     is distinct from (old.id, old.company_id, old.kind, old.title, old.payload, old.requested_by, old.requested_at, old.result) then
    raise exception 'Onay talebinin içeriği değiştirilemez.';
  end if;
  if current_user = 'authenticated' then new.decided_at := now(); end if;
  return new;
end $$;
create trigger approvals_guard before update on vexora.approvals for each row execute function vexora.approvals_guard();

-- ---------- Proje ve iş yönetimi ----------
create table vexora.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  title text not null check (length(title) between 1 and 200),
  description text,
  status text not null default 'todo' check (status in ('backlog','todo','doing','review','done')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  assignee text,
  due_date date,
  parent_id uuid references vexora.tasks(id),
  depends_on uuid[] not null default '{}',
  github_url text check (github_url is null or github_url ~ '^https://github\.com/'),
  progress int not null default 0 check (progress between 0 and 100),
  needs_live_approval boolean not null default false,
  recurring text check (recurring in ('daily','weekly') or recurring is null),
  sort double precision not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  archived_at timestamptz
);

-- ---------- Finans ----------
create table vexora.fin_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  kind text not null check (kind in ('bank','cash','card','virtual_pos','other')),
  currency text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  opening_balance numeric(16,2) not null default 0,
  bank_name text,
  iban_last4 text check (iban_last4 is null or iban_last4 ~ '^[0-9]{4}$'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.fin_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  direction text not null check (direction in ('outgoing','incoming')),
  number text,
  counterparty text not null,
  issue_date date not null,
  due_date date,
  amount numeric(16,2) not null check (amount >= 0),
  tax_amount numeric(16,2) not null default 0 check (tax_amount >= 0),
  currency text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'issued' check (status in ('draft','issued','paid','overdue','cancelled')),
  document_id uuid,
  note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.fin_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  account_id uuid references vexora.fin_accounts(id),
  kind text not null check (kind in ('income','expense')),
  amount numeric(16,2) not null check (amount > 0),
  currency text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  category text not null,
  occurred_on date not null default current_date,
  description text,
  counterparty text,
  invoice_id uuid references vexora.fin_invoices(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create index fin_tx_company_date on vexora.fin_transactions (company_id, occurred_on desc);
create table vexora.fin_budgets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  period text not null check (period ~ '^[0-9]{4}(-[0-9]{2})?$'),
  category text not null,
  amount numeric(16,2) not null check (amount >= 0),
  currency text not null default 'TRY',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (company_id, period, category, currency)
);
create table vexora.fin_recurring (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  vendor text,
  category text not null check (category in ('abonelik','sunucu','api','alan_adi','reklam','personel','kira','vergi','diger')),
  amount numeric(16,2) not null check (amount >= 0),
  currency text not null default 'TRY',
  cycle text not null default 'monthly' check (cycle in ('monthly','yearly','once')),
  next_due date,
  remind_days int not null default 3,
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.fin_tax_calendar (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  title text not null,
  due_date date not null,
  amount numeric(16,2),
  currency text not null default 'TRY',
  status text not null default 'pending' check (status in ('pending','filed','paid')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.fin_goals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  title text not null,
  metric text not null check (metric in ('gelir','kar','gider_tavani','kullanici','satis')),
  target numeric(16,2) not null,
  currency text,
  period text not null check (period ~ '^[0-9]{4}(-[0-9]{2})?$'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);

-- ---------- İnsan kaynakları ----------
create table vexora.hr_departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  parent_id uuid references vexora.hr_departments(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.hr_employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  department_id uuid references vexora.hr_departments(id),
  manager_id uuid references vexora.hr_employees(id),
  user_id uuid references vexora.members(user_id),
  full_name text not null,
  title text,
  email text,
  phone text,
  employment_type text not null default 'full_time' check (employment_type in ('full_time','part_time','contractor','intern')),
  start_date date,
  end_date date,
  responsibilities text,
  goals text,
  status text not null default 'active' check (status in ('active','on_leave','left')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
-- Maaş ve prim ayrı tabloda: yalnız sahip ve yöneticiler görür.
create table vexora.hr_compensation (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  employee_id uuid not null references vexora.hr_employees(id),
  kind text not null check (kind in ('maas','prim','yan_hak')),
  amount numeric(16,2) not null check (amount >= 0),
  currency text not null default 'TRY',
  period text not null check (period ~ '^[0-9]{4}(-[0-9]{2})?$'),
  note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.hr_leaves (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  employee_id uuid not null references vexora.hr_employees(id),
  kind text not null check (kind in ('yillik','hastalik','mazeret','ucretsiz','diger')),
  start_date date not null, end_date date not null check (end_date >= start_date),
  status text not null default 'requested' check (status in ('requested','approved','rejected')),
  note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.hr_shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  employee_id uuid not null references vexora.hr_employees(id),
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.hr_reviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  employee_id uuid not null references vexora.hr_employees(id),
  period text not null,
  score int check (score between 1 and 5),
  summary text,
  goals text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.hr_candidates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  full_name text not null,
  position text not null,
  stage text not null default 'applied' check (stage in ('applied','screening','interview','offer','hired','rejected')),
  email text, phone text, source text, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);

-- ---------- Pazarlama ----------
create table vexora.mkt_social_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  platform text not null check (platform in ('instagram','tiktok','x','youtube','facebook','linkedin','other')),
  handle text not null,
  url text,
  connection text not null default 'manual' check (connection in ('manual','direct_api','pending_access')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (company_id, platform, handle)
);
create table vexora.mkt_content (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  platform text not null,
  title text not null,
  caption text,
  media_path text,
  scheduled_at timestamptz,
  status text not null default 'idea' check (status in ('idea','draft','review','approved','scheduled','published','rejected')),
  approved_by uuid,
  published_url text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.mkt_campaigns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  channel text not null,
  goal text,
  budget numeric(16,2) not null default 0,
  spent numeric(16,2) not null default 0,
  currency text not null default 'TRY',
  start_date date, end_date date,
  status text not null default 'planned' check (status in ('planned','active','paused','finished')),
  results jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.mkt_partners (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  kind text not null default 'influencer' check (kind in ('influencer','pr','ajans')),
  name text not null,
  platform text, handle text,
  status text not null default 'aday' check (status in ('aday','gorusme','anlasma','yayinda','bitti')),
  fee numeric(16,2), currency text default 'TRY', notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);

-- ---------- Doküman merkezi ----------
create table vexora.doc_folders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  parent_id uuid references vexora.doc_folders(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  folder_id uuid references vexora.doc_folders(id),
  title text not null,
  category text not null default 'genel' check (category in ('sirket','sozlesme','fatura','marka','personel','urun','tasarim','proje','genel')),
  storage_path text not null,
  mime text, size_bytes bigint,
  version int not null default 1,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.document_versions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  document_id uuid not null references vexora.documents(id),
  version int not null,
  storage_path text not null,
  size_bytes bigint,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

-- ---------- PANAMA ----------
create table vexora.pan_setup_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  area text not null,
  title text not null,
  status text not null default 'todo' check (status in ('todo','doing','waiting','done')),
  due_date date,
  budget numeric(16,2), currency text default 'TRY',
  notes text,
  sort int not null default 100,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  kind text not null check (kind in ('kumas','atolye','uretici','aksesuar','etiket_ambalaj','lojistik','diger')),
  city text, contact text, phone text, email text,
  rating int check (rating between 1 and 5),
  status text not null default 'arastirma' check (status in ('arastirma','gorusme','numune','anlasma','pasif')),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_collections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null,
  season text,
  gender text not null default 'unisex' check (gender in ('kadin','erkek','unisex')),
  launch_date date,
  status text not null default 'fikir' check (status in ('fikir','tasarim','numune','uretim','lansman','satista','arsiv')),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  collection_id uuid references vexora.pan_collections(id),
  code text not null check (code ~ '^[A-Z0-9]{2,10}$'),
  name text not null,
  category text not null,
  gender text not null default 'unisex' check (gender in ('kadin','erkek','unisex')),
  description text,
  fabric text, composition text,
  sale_price numeric(16,2), unit_cost numeric(16,2), currency text not null default 'TRY',
  status text not null default 'tasarim' check (status in ('tasarim','numune','onayli','uretim','satista','arsiv')),
  tech_sheet jsonb not null default '{}'::jsonb,
  size_chart jsonb not null default '{}'::jsonb,
  image_paths text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (company_id, code)
);
create table vexora.pan_variants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  product_id uuid not null references vexora.pan_products(id),
  size text not null, color text not null,
  sku text not null unique,
  barcode text unique check (barcode is null or barcode ~ '^[0-9]{13}$'),
  min_stock int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (product_id, size, color)
);
create table vexora.pan_samples (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  product_id uuid not null references vexora.pan_products(id),
  supplier_id uuid references vexora.pan_suppliers(id),
  requested_on date, received_on date,
  status text not null default 'istendi' check (status in ('istendi','yolda','geldi','revize','onaylandi','reddedildi')),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  supplier_id uuid references vexora.pan_suppliers(id),
  name text not null, unit text not null default 'metre',
  unit_cost numeric(16,2), currency text not null default 'TRY',
  stock_qty numeric(14,2) not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_production_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  product_id uuid not null references vexora.pan_products(id),
  supplier_id uuid references vexora.pan_suppliers(id),
  quantity int not null check (quantity > 0),
  unit_cost numeric(16,2), currency text not null default 'TRY',
  stage text not null default 'planlandi' check (stage in ('planlandi','kesim','dikim','utu_paket','kalite_kontrol','tamamlandi','iptal')),
  due_date date,
  defect_qty int not null default 0 check (defect_qty >= 0),
  qc_notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_warehouses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  name text not null, address text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_stock_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  variant_id uuid not null references vexora.pan_variants(id),
  warehouse_id uuid not null references vexora.pan_warehouses(id),
  qty int not null check (qty <> 0),
  reason text not null check (reason in ('giris','cikis','sayim','transfer','fire','iade')),
  unit_cost numeric(16,2),
  ref text,
  at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create view vexora.pan_stock with (security_invoker = true) as
  select m.company_id, m.variant_id, m.warehouse_id, sum(m.qty)::int as qty
  from vexora.pan_stock_movements m where m.archived_at is null
  group by m.company_id, m.variant_id, m.warehouse_id;

create table vexora.sales_channels (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  kind text not null check (kind in ('web','trendyol','hepsiburada','amazon','shopify','diger')),
  name text not null,
  status text not null default 'baglanmadi' check (status in ('baglanmadi','test','aktif','durduruldu')),
  commission_rate numeric(5,2),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (company_id, kind, name)
);
create table vexora.pan_customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  full_name text not null, email text, phone text, city text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  channel_id uuid references vexora.sales_channels(id),
  external_id text,
  customer_id uuid references vexora.pan_customers(id),
  status text not null default 'yeni' check (status in ('yeni','hazirlaniyor','kargoda','teslim','iade','iptal')),
  total numeric(16,2) not null default 0, currency text not null default 'TRY',
  shipping_cost numeric(16,2) not null default 0, commission numeric(16,2) not null default 0,
  carrier text, tracking_no text,
  ordered_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_order_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  order_id uuid not null references vexora.pan_orders(id),
  variant_id uuid references vexora.pan_variants(id),
  qty int not null check (qty > 0),
  unit_price numeric(16,2) not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table vexora.pan_coupons (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references vexora.companies(id),
  code text not null, kind text not null check (kind in ('yuzde','tutar')),
  value numeric(10,2) not null check (value > 0),
  starts_on date, ends_on date, max_uses int, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (company_id, code)
);

-- ---------- Ortak: RLS, denetim, silme koruması ----------
do $$
declare t text;
begin
  foreach t in array array[
    'tasks','fin_accounts','fin_invoices','fin_transactions','fin_budgets','fin_recurring','fin_tax_calendar','fin_goals',
    'hr_departments','hr_employees','hr_leaves','hr_shifts','hr_reviews','hr_candidates',
    'mkt_social_accounts','mkt_content','mkt_campaigns','mkt_partners',
    'doc_folders','documents',
    'pan_setup_steps','pan_suppliers','pan_collections','pan_products','pan_variants','pan_samples','pan_materials',
    'pan_production_orders','pan_warehouses','pan_stock_movements','sales_channels','pan_customers','pan_orders','pan_order_items','pan_coupons'
  ] loop
    execute format('alter table vexora.%I enable row level security', t);
    execute format('create policy %I on vexora.%I for select to authenticated using (vexora.can_read(company_id))', t || '_read', t);
    execute format('create policy %I on vexora.%I for insert to authenticated with check (vexora.can_write(company_id))', t || '_insert', t);
    execute format('create policy %I on vexora.%I for update to authenticated using (vexora.can_write(company_id)) with check (vexora.can_write(company_id))', t || '_update', t);
    execute format('create trigger %I before update on vexora.%I for each row execute function vexora.touch()', t || '_touch', t);
    execute format('create trigger %I after insert or update on vexora.%I for each row execute function vexora.audit_row()', t || '_audit', t);
    execute format('create trigger %I before delete on vexora.%I for each row execute function vexora.no_delete()', t || '_no_delete', t);
  end loop;
end $$;

-- Maaş/prim: yalnız sahip ve yönetici
alter table vexora.hr_compensation enable row level security;
create policy hr_comp_admin on vexora.hr_compensation for all to authenticated using (vexora.is_admin()) with check (vexora.is_admin());
create trigger hr_compensation_touch before update on vexora.hr_compensation for each row execute function vexora.touch();
create trigger hr_compensation_audit after insert or update on vexora.hr_compensation for each row execute function vexora.audit_row();
create trigger hr_compensation_no_delete before delete on vexora.hr_compensation for each row execute function vexora.no_delete();

alter table vexora.document_versions enable row level security;
create policy docv_read on vexora.document_versions for select to authenticated using (vexora.can_read(company_id));
create policy docv_insert on vexora.document_versions for insert to authenticated with check (vexora.can_write(company_id));
create trigger document_versions_no_delete before delete on vexora.document_versions for each row execute function vexora.no_delete();

grant select, insert, update on all tables in schema vexora to authenticated;
revoke insert, update on vexora.audit_log, vexora.metrics from authenticated;
grant select on vexora.pan_stock, vexora.metrics_latest to authenticated;
grant all on all tables in schema vexora to service_role;

-- ---------- Raporlama görünümleri ----------
create view vexora.fin_monthly with (security_invoker = true) as
  select company_id, currency, date_trunc('month', occurred_on)::date as month,
         sum(amount) filter (where kind = 'income') as income,
         sum(amount) filter (where kind = 'expense') as expense
  from vexora.fin_transactions where archived_at is null
  group by company_id, currency, date_trunc('month', occurred_on);
grant select on vexora.fin_monthly to authenticated;

-- ---------- Belgeler için özel depo (dosya yolu: <company_id>/...) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('vexora-docs', 'vexora-docs', false, 52428800)
on conflict (id) do nothing;
create policy "vexora docs read" on storage.objects for select to authenticated
  using (bucket_id = 'vexora-docs' and vexora.can_read(((storage.foldername(name))[1])::uuid));
create policy "vexora docs write" on storage.objects for insert to authenticated
  with check (bucket_id = 'vexora-docs' and vexora.can_write(((storage.foldername(name))[1])::uuid));
