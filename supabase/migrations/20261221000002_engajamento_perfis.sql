-- Lista de perfis para comentar, por cliente (rotina de engajamento).
-- last_commented_on mostra há quantos dias não se comenta em cada perfil.

create table public.engagement_profiles (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  handle text not null,                -- @ do perfil, sem o arroba
  note text,                           -- por que vale comentar (ex.: "turismo local", "condomínios")
  last_commented_on date,
  created_at timestamptz not null default now(),
  unique (client_id, handle)
);
create index on public.engagement_profiles (organization_id, client_id);

alter table public.engagement_profiles enable row level security;
create policy "modulo social" on public.engagement_profiles for all to authenticated
  using (public.has_module(organization_id, 'social')) with check (public.has_module(organization_id, 'social'));

notify pgrst, 'reload schema';
