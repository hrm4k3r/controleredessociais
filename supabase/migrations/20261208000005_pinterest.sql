-- Pinterest: uma conexão OAuth por conta (cliente + rede Pinterest). Tokens só acessíveis pelo servidor (RLS sem políticas = só service_role).
create table public.pinterest_connections (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  account_id uuid primary key references public.accounts(id) on delete cascade,
  username text,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  refresh_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pinterest_connections enable row level security;
notify pgrst, 'reload schema';
