-- Tarefas: campo para registrar a resposta do cliente à solicitação.
alter table public.tasks add column if not exists client_reply text;
