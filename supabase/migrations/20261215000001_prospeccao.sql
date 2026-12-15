-- Prospecção de Clientes (sexto módulo, 'prospeccao'): contatos levantados (ex.: Google Meu Negócio) importados de CSV,
-- com acompanhamento da abordagem (status, anotações, retorno).

alter table public.organizations alter column modules set default array['social','dev','financeiro','agenda','impressos','prospeccao'];
update public.organizations set modules = array_append(modules, 'prospeccao') where not ('prospeccao' = any(modules));

create table public.prospects (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  id uuid primary key default gen_random_uuid(),
  list_name text not null default 'Geral',           -- lista/arquivo de origem (ex.: eletricistas São Lourenço)
  dedupe_key text not null,                           -- nome normalizado + telefone: evita duplicar ao reimportar
  name text not null check (length(trim(name)) > 0),
  address text,
  neighborhood text,
  rating numeric(2,1) check (rating between 0 and 5),
  reviews integer check (reviews >= 0),
  phone text,
  instagram text,
  facebook text,
  website text,
  kind text,                                          -- tipo de negócio
  audience text,                                      -- público-alvo aparente
  strengths text,
  weaknesses text,
  presence text check (presence in ('fraco','medio','forte')),   -- presença digital
  responds_reviews text check (responds_reviews in ('sim','nao','sem')),
  status text not null default 'novo' check (status in ('novo','contatado','respondeu','reuniao','fechado','descartado')),
  notes text,
  contacted_at date,
  next_contact date,
  created_at timestamptz not null default now(),
  unique (organization_id, dedupe_key)
);
create index on public.prospects (organization_id, list_name);
create index on public.prospects (organization_id, status);

alter table public.prospects enable row level security;
create policy "modulo prospeccao" on public.prospects for all to authenticated
  using (public.has_module(organization_id, 'prospeccao')) with check (public.has_module(organization_id, 'prospeccao'));

notify pgrst, 'reload schema';
