-- Impressos: link do material de cada página (Drive, Dropbox, etc.).
alter table public.print_pages add column if not exists material_url text;
