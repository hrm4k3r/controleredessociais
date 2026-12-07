-- Notificações push (alertas de prazo das tarefas): um registro por aparelho/navegador.
create table public.push_subscriptions (
  organization_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "proprias assinaturas" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
notify pgrst, 'reload schema';
