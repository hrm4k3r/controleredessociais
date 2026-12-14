-- Resultado do post (Instagram e Facebook): % das visualizações que vieram de seguidores (o resto são não seguidores).
alter table public.post_results
  add column if not exists followers_pct smallint check (followers_pct between 0 and 100);

notify pgrst, 'reload schema';
