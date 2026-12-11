# Integração com a Meta (Instagram e Facebook)

Busca automaticamente os números de **Instagram** e **Facebook** (somente leitura) e preenche os campos das telas **Métricas semanais** e **Fechamento mensal**. Nada é salvo sozinho: a pessoa confere e clica em Salvar.

## Como funciona
- Um **app** na Meta ("Rixxer Hub") e um **usuário do sistema** no Business Manager geram um **token que não expira**.
- O sistema usa esse token para ler as Páginas e os Instagram profissionais **liberados a esse usuário do sistema**.
- Cada conta do cliente (cliente + rede) é ligada ao ativo da Meta em **Cadastros → Ligar contas Meta** (`/meta`), que guarda o ID em `accounts.meta_id`.
- O botão **"⬇ Buscar da Meta"** consulta o período da tela (semana, segunda a domingo; ou mês fechado) e preenche os campos.

## Configuração única (já feita)
1. App criado em developers.facebook.com com os casos de uso **"Gerenciar mensagens e conteúdo no Instagram"** e **"Gerenciar tudo na sua Página"**, vinculado ao portfólio empresarial.
2. Permissões de leitura no app: `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`, `read_insights` (e as equivalentes `instagram_business_*`).
3. No Business Manager: usuário do sistema **Rixxer Hub** (administrador), com **função no app** (Contas → Apps → Atribuir pessoas) e token gerado sem expiração.
4. Variáveis na Vercel: `META_ACCESS_TOKEN` (secreto) e `META_APP_ID`. Opcional: `META_GRAPH_VERSION`.
5. Migração `20261208000004_contas_meta.sql` aplicada.

## Passo a passo: adicionar uma conta nova
Para cada cliente novo (ou rede nova de um cliente):

1. **O Instagram do cliente precisa ser profissional** (Empresa ou Criador) e **ligado a uma Página do Facebook** (Instagram → Configurações → Tipo de conta e ferramentas; e Conta → Página). Conta pessoal não tem Insights.
2. **Trazer a Página e o Instagram para o Business Manager**, se ainda não estiverem lá:
   - Business Manager → **Configurações da empresa → Contas → Páginas → Adicionar → Solicitar acesso a uma Página**. O dono da Página aprova.
   - Em **Contas do Instagram**, confira que o perfil aparece. Se estiver com **"Login necessário"**, ligue-o à Página do cliente (aba **Ativos conectados**).
3. **Atribuir ao usuário do sistema "Rixxer Hub":**
   - Configurações da empresa → **Usuários → Usuários do sistema → Rixxer Hub → Adicionar ativos**.
   - **Páginas**: marque a Página e ligue só **Insights**.
   - **Contas do Instagram**: marque o perfil com permissão de ver desempenho.
   - **Não é preciso gerar o token de novo**: ele passa a enxergar o ativo novo.
4. **Ligar no sistema:** Cadastros → **Ligar contas Meta**. Escolha a Página (Facebook) e o Instagram do cliente nas listas e clique em **Salvar ligações**. O sistema sugere pelo nome; confira.
5. **Testar:** em Métricas semanais (ou Fechamento mensal), clique em **Buscar da Meta**, compare os números com o painel do Instagram/Facebook e salve.

> A conta do cliente precisa existir antes em Cadastros → Contas (rede Instagram/Facebook marcada para o cliente).

## O que é preenchido
| Campo | Instagram | Facebook |
|---|---|---|
| Seguidores | seguidores atuais | seguidores atuais da Página |
| Alcance | `reach` | `page_total_media_view_unique` |
| Visualizações | `views` | `page_media_view` |
| Interações | `total_interactions` | `page_post_engagements` |
| Cliques/visitas | `profile_views` + `profile_links_taps` | `page_views_total` |

## Limites e cuidados
- **Seguidores = valor de agora.** A Meta não entrega o histórico do total.
- **Alcance do Facebook no mês:** a Meta não entrega o mês exato; o sistema usa os últimos 28 dias e avisa. Na semana, o valor é exato.
- **Instagram limita a 30 dias por consulta:** em meses de 31 dias, o último dia pode ficar de fora (o sistema avisa).
- Qualquer métrica que falhar aparece em **Avisos** abaixo do botão, sem preencher um valor errado.
- O token é secreto: fica só na Vercel. Se vazar, gere outro e invalide o antigo no Business Manager.
- Google Meu Negócio, TikTok e YouTube continuam manuais.

## Problemas comuns
| Sintoma | Causa / solução |
|---|---|
| "Nenhuma permissão disponível" ao gerar o token | O usuário do sistema não tem função no app: Contas → Apps → Atribuir pessoas. Recarregue a página (Ctrl+Shift+R) depois de atribuir. |
| Conta não aparece em "Ligar contas Meta" | Falta atribuir a Página/Instagram ao usuário do sistema (passo 3). |
| "Redirecting..." ao testar rotas | Rotas de teste devem ficar em `/api/cron/…` (públicas pelo `proxy.ts`, protegidas por `CRON_SECRET`). |
| Erro "Page Access Token" no Facebook | Use o token da Página (o sistema já faz isso via `me/accounts`); confirme que a Página está atribuída ao usuário do sistema. |
| Coluna `meta_id` não encontrada | Rode a migração e `notify pgrst, 'reload schema';` no SQL Editor. |

## Teste rápido da conexão
```bash
curl -s -H "Authorization: Bearer SEU_CRON_SECRET" https://hub.rixxer.com.br/api/cron/meta-teste
```
Lista as Páginas e Instagram que o token enxerga e lê os últimos 30 dias, métrica por métrica.
