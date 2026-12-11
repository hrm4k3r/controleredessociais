# Google Meu Negócio (Perfil da Empresa): integração

Lê, por mês, os números de cada local (loja) do cliente: visualizações (impressões no Maps e na Pesquisa), ligações, rotas, cliques no site, mensagens e reservas. Somente leitura.

## Pré-requisitos
1. Acesso à API aprovado pelo Google (formulário "Application for Basic API Access" para o projeto do Google Cloud). Sem isso a cota é 0 e as buscas falham.
2. No projeto: ativar **Business Profile Performance API**, **My Business Account Management API** e **My Business Business Information API**.
3. Tela de consentimento OAuth: adicionar o escopo `https://www.googleapis.com/auth/business.manage`.
4. Cliente OAuth (o mesmo do YouTube): adicionar o redirecionamento `https://hub.rixxer.com.br/api/gmn/callback`.
5. Migração `20261208000007_google_meu_negocio.sql` no Supabase.
6. Variáveis: as mesmas `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (opcional `GMN_REDIRECT_URI`).

## Uso
1. Em Cadastros → Ligar contas → Google Meu Negócio, clique em **Conectar** com o login que é Gerente dos perfis dos clientes (uma conexão serve para todos).
2. Na tabela de ligações, escolha o local de cada cliente e salve (o mesmo local não pode ficar em dois clientes).
3. No Fechamento mensal, **Buscar das redes** preenche visualizações, interações, ligações, rotas, cliques no site, mensagens e reservas.

## Observações
- Só mensal: a busca semanal ignora o Google Meu Negócio.
- Visualizações = soma das impressões (Maps + Pesquisa, computador + celular); confira com o painel do Perfil da Empresa.
- Interações = ligações + rotas + site + mensagens + reservas.
