-- Google Meu Negócio: UMA conexão OAuth (Google) por organização, com o login que administra os perfis dos clientes.
-- Cada conta "Google Meu Negócio" de cliente guarda o ID do local em accounts.meta_id (mesmo campo da Meta).
-- Tokens só acessíveis pelo servidor (RLS sem políticas = só service_role).
create table public.gmn_connections (
  organization_id uuid primary key default public.current_org() references public.organizations(id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.gmn_connections enable row level security;
notify pgrst, 'reload schema';
