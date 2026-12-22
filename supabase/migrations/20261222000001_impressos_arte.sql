-- Impressos: imagem da arte pronta de cada página (anunciante), para ver no cartão do quadro.
alter table public.print_pages add column if not exists art_path text;

-- Bucket privado; os arquivos ficam em {organization_id}/{page_id}.jpg e são lidos por link assinado.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('impressos-artes', 'impressos-artes', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

create policy "impressos artes: modulo impressos" on storage.objects for all to authenticated
  using (bucket_id = 'impressos-artes' and public.has_module(((storage.foldername(name))[1])::uuid, 'impressos'))
  with check (bucket_id = 'impressos-artes' and public.has_module(((storage.foldername(name))[1])::uuid, 'impressos'));

notify pgrst, 'reload schema';
