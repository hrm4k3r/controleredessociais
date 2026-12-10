-- Google Analytics (GA4): uma conexão OAuth (Google) por organização, a propriedade de cada cliente e os retratos semanais.
-- Tudo acessado só pelo servidor (RLS ligado, sem políticas = só service_role).
create table public.ga_connections (
  organization_id uuid primary key default public.current_org() references public.organizations(id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ga_connections enable row level security;

-- Propriedade GA4 de cada cliente (uma por cliente; a mesma propriedade não pode ficar em dois clientes).
create table public.ga_properties (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  client_id uuid primary key references public.clients(id) on delete cascade,
  property_id text not null check (property_id ~ '^[0-9]{5,15}$'),
  name text,
  created_at timestamptz not null default now(),
  unique (organization_id, property_id)
);
alter table public.ga_properties enable row level security;

-- Retrato de cada semana (segunda a domingo): totais, comparação com a semana anterior e quebras (dia, hora, aparelho, origem, páginas, local...).
create table public.ga_snapshots (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  data jsonb not null,
  collected_at timestamptz not null default now(),
  primary key (client_id, period_start)
);
alter table public.ga_snapshots enable row level security;
notify pgrst, 'reload schema';
