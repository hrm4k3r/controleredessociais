# Integração com o Pinterest

Busca **seguidores, impressões, engajamentos e cliques de saída** de cada conta de Pinterest e preenche as telas de métricas (junto com Meta, no mesmo botão **"Buscar das redes"**). Nada é salvo sozinho.

## Como funciona
- A API v5 do Pinterest só aceita **autorização por conta (OAuth)**: não existe token único da agência como na Meta. Cada conta de cliente é **conectada uma vez** em **Cadastros → Ligar contas → Pinterest → Conectar**, logando no Pinterest do cliente.
- Os tokens ficam na tabela `pinterest_connections`, sem política de acesso (só o servidor lê). O sistema **renova o acesso sozinho** quando falta menos de 1 dia para vencer.
- Se a renovação falhar (acesso revogado ou expirado), a tela mostra o aviso: clique em **Reconectar**.

## Configuração única
1. Criar o app em developers.pinterest.com (com a conta do Pinterest da Rixxer) e obter o **App ID** e o **App secret**.
2. Cadastrar a **Redirect URI**: `https://hub.rixxer.com.br/api/pinterest/callback`.
3. Variáveis na Vercel: `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` (secreto). Redeploy.
4. Migração `20261208000005_pinterest.sql` no Supabase.
5. Em Ligar contas, **Conectar** cada conta (a conta precisa estar marcada em Cadastros → Contas).

## O que é preenchido
| Campo | Pinterest |
|---|---|
| Seguidores | seguidores atuais |
| Visualizações | `IMPRESSION` (impressões) |
| Interações | `ENGAGEMENT` (engajamentos) |
| Cliques/visitas | `OUTBOUND_CLICK` (cliques de saída) |
| Alcance | "Público total", se a API entregar; senão, lançar à mão |

## Limites
- O app novo começa com acesso **Trial** (limite diário de chamadas). Para uso amplo, o Pinterest pede a **atualização para Standard**, com vídeo mostrando o fluxo de login.
- Seguidores = valor de agora. O período das análises é o da tela (semana ou mês fechado; a API aceita até 90 dias).
- Qualquer métrica que a API recusar aparece em **Avisos**, sem preencher valor errado.
