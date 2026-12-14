-- Resultado do post: visitas ao perfil e novos seguidores atribuídos ao post (Insights do Instagram: "Visitas ao perfil" e "Seguidores").
alter table public.post_results
  add column if not exists profile_visits integer check (profile_visits >= 0),
  add column if not exists follows integer check (follows >= 0);

notify pgrst, 'reload schema';
