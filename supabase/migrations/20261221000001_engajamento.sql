-- Rotina diária de engajamento (módulo social): por cliente e por dia, quantos comentários em outros perfis,
-- compartilhamentos em grupos, respostas aos comentários e mensagens respondidas, mais uma observação.

create table public.engagement_log (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  day date not null,
  comments integer not null default 0 check (comments >= 0),   -- comentários feitos em perfis de outras pessoas
  groups integer not null default 0 check (groups >= 0),       -- compartilhamentos em grupos do Facebook
  replies integer not null default 0 check (replies >= 0),     -- respostas aos comentários dos nossos posts
  dms integer not null default 0 check (dms >= 0),             -- mensagens diretas respondidas
  notes text,                                                  -- alvos do dia, grupos usados etc.
  updated_at timestamptz not null default now(),
  unique (client_id, day)
);
create index on public.engagement_log (organization_id, day);

alter table public.engagement_log enable row level security;
create policy "modulo social" on public.engagement_log for all to authenticated
  using (public.has_module(organization_id, 'social')) with check (public.has_module(organization_id, 'social'));

notify pgrst, 'reload schema';
