# Integração com o YouTube

Busca **inscritos, visualizações, interações e espectadores únicos** de cada canal e preenche as telas de métricas (mesmo botão **"Buscar das redes"** da Meta e do Pinterest). Nada é salvo sozinho.

## Como funciona
- Login **Google (OAuth) por canal**: cada canal é conectado uma vez em **Cadastros → Ligar contas → YouTube → Conectar**. O Google pede para escolher a conta e o **canal** (use o login que administra o canal).
- Os tokens ficam em `youtube_connections` (sem política de acesso: só o servidor lê). O acesso do Google dura 1 hora e o sistema renova sozinho com o token permanente.
- Escopos (somente leitura): `yt-analytics.readonly` e `youtube.readonly`.

## Configuração única
1. Em console.cloud.google.com, criar um projeto (ex.: "Rixxer Hub") e **ativar** as APIs **YouTube Analytics API** e **YouTube Data API v3**.
2. **Tela de consentimento OAuth** (Google Auth Platform): tipo **Externo**; nome "Rixxer Hub"; e-mail de suporte; site e **link da política de privacidade** (veja `docs/politica-de-privacidade.md`); domínio autorizado; escopos acima.
3. **Publicar o app** (status "Em produção"). Em modo **Teste**, o token permanente expira em **7 dias**; em produção, mesmo sem verificação do Google, ele não expira (a tela de login mostra o aviso "app não verificado" e o limite é de 100 usuários, suficiente aqui).
4. **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**. Em **URIs de redirecionamento autorizados**: `https://hub.rixxer.com.br/api/youtube/callback`.
5. Variáveis na Vercel: `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (secreto). Redeploy.
6. Migração `20261208000006_youtube.sql` no Supabase.
7. Em Ligar contas, **Conectar** cada canal (a rede YouTube precisa estar marcada em Cadastros → Contas).

## O que é preenchido
| Campo | YouTube |
|---|---|
| Seguidores | inscritos atuais (se o canal não ocultar) |
| Visualizações | `views` |
| Interações | `likes` + `comments` + `shares` |
| Alcance | soma diária de `uniques` (espectadores únicos por dia; a API não entrega o total do período). Pode superestimar um pouco, porque quem assiste em dois dias conta duas vezes; senão, lançar à mão |
| Cliques/visitas | não existe no YouTube |

## Limites
- Inscritos = valor de agora.
- Qualquer métrica que a API recusar aparece em **Avisos**, sem preencher valor errado.
- Se o Google deixar de renovar o acesso (acesso revogado), a tela mostra o aviso: clique em **Reconectar**.
