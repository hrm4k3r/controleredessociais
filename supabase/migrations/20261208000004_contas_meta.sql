-- Ligação da conta (cliente + rede) com o ativo da Meta: ID da Página (Facebook) ou da conta profissional (Instagram).
alter table public.accounts add column if not exists meta_id text;
notify pgrst, 'reload schema';
