-- % de seguidores com uma casa decimal, como o Instagram informa (ex.: 86,7%).
alter table public.post_results alter column followers_pct type numeric(4,1) using followers_pct::numeric(4,1);

notify pgrst, 'reload schema';
