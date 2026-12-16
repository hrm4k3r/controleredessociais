/**
 * Dicas de onde coletar cada número em cada rede (os nomes mudam de uma rede para outra).
 * Os nomes dos campos do sistema continuam os mesmos; isto só orienta o preenchimento.
 * Fonte: painéis conferidos em nov/2026 (ver docs/coleta-instagram.md). Revisar se a rede mudar o painel.
 */
export type HintField = "followers" | "views" | "reach" | "interactions" | "clicks";

export type NetworkHint = {
  /** Onde abrir e qual período usar. */
  where: string;
  fields: Partial<Record<HintField, string>>;
  /** Campos próprios (Google). */
  extra?: Record<string, string>;
  note?: string;
};

/** Números que a rede não tem: o campo não aparece para lançar (e não é destacado em amarelo na busca). */
export const NOT_AVAILABLE: Record<string, HintField[]> = { YouTube: ["clicks"] };

export const FIELD_LABEL: Record<HintField, string> = { followers: "Seguidores (total)", views: "Visualizações", reach: "Alcance", interactions: "Interações", clicks: "Cliques/Visitas" };

export const COLLECT_HINTS: Record<string, NetworkHint> = {
  Instagram: {
    where: "App/site do Instagram → Painel profissional → Insights. Período: Últimos 7 dias (semanal) ou o mês fechado, personalizado (mensal).",
    fields: {
      followers: "Aba Público → Seguidores (total atual).",
      views: "Aba Desempenho → cartão Visualizações.",
      reach: "Aba Desempenho → cartão Visualizadores (o antigo alcance).",
      interactions: "Aba Desempenho → Interações por tipo de conteúdo, filtro Tudo: somar Posts + Reels + Stories (+ ao vivo). Cuidado: o gráfico logo acima, \"Visualizações por tipo de conteúdo\", tem o mesmo desenho, mas não é este.",
      clicks: "Aba Desempenho → Atividade do perfil: Visitas ao perfil + Toques no link da bio (somar os dois).",
    },
  },
  Facebook: {
    where: "Meta Business Suite → Insights, com a Página selecionada. Período: o mês fechado.",
    fields: {
      followers: "Total de seguidores da Página (cabeçalho da Página). Não use o cartão Seguidores dos Insights: ele mostra só os ganhos do período.",
      views: "Cartão Visualizações.",
      reach: "Cartão Visualizadores.",
      interactions: "Cartão Interações com o conteúdo.",
      clicks: "Visitas (à Página) + Cliques no link (somar).",
    },
  },
  Pinterest: {
    where: "Pinterest → Analytics → Visão geral. Período: Personalizado, do dia 1 ao último dia do mês; tipo de conteúdo: Todos.",
    fields: {
      followers: "Total de seguidores na página do perfil (não aparece na Visão geral).",
      views: "Impressões.",
      reach: "Público total.",
      interactions: "Engajamentos.",
      clicks: "Cliques de saída.",
    },
    note: "Os cartões arredondam (3,14 mil). Passe o mouse no gráfico ou use Exportar para o valor exato.",
  },
  TikTok: {
    where: "TikTok Studio → Análise. No seletor do canto superior direito escolha Personalizado: do dia 1 ao último dia do mês (ex.: 1 de nov – 30). Confira em CADA aba, pois o período volta para \"Últimos 7 dias\".",
    fields: {
      followers: "Aba Seguidores → Total de seguidores (\"Todo o tempo\").",
      views: "Aba Visão geral → Visualizações de vídeo.",
      reach: "Aba Espectadores → Total de espectadores, com o período do mês selecionado.",
      interactions: "Aba Visão geral: Curtidas + Comentários + Compartilhamentos (somar os três).",
      clicks: "Aba Visão geral → Visualizações de perfil.",
    },
    note: "Recompensas estimadas não é métrica de desempenho. Se o painel mostra 0, lance 0 (dado real). Abas Conteúdo e Espectadores abrem em \"Últimos 7 dias\": troque o período antes de ler.",
  },
  YouTube: {
    where: "YouTube Studio → Insights (menu à esquerda). Em \"Principais métricas\", escolha o mês fechado no seletor (ex.: novembro), não 28 dias.",
    fields: {
      followers: "Insights → cartão Total de inscritos (o cartão \"Inscritos\" ao lado é só o ganho do mês).",
      views: "Insights → Principais métricas → Visualizações (com o mês selecionado).",
      reach: "Insights → aba Público → Espectadores únicos (semanal: escolha o período personalizado de segunda a domingo; mensal: o mês fechado). A API do YouTube não entrega esse número, então é manual.",
      interactions: "Insights → Modo avançado (período 1–30 do mês): na linha Total, some Marcações \"Gostei\" + Compartilhamentos + Comentários adicionados (se faltar coluna, use o \"+\" ao lado da tabela). Se tudo vier 0, lance 0.",
      clicks: "O YouTube não tem equivalente: deixe em branco.",
    },
    note: "Os cartões \"últimos 28 dias\" (Conteúdo principal, Engajamento dos espectadores etc.) não servem: use só os que seguem o mês selecionado. Tempo de exibição e Inscritos ganhos não têm campo no sistema.",
  },
  "Google Meu Negócio": {
    where: "Perfil da Empresa no Google → Desempenho. Período: o mês fechado (disponível a partir do dia 5; o Google demora 2–3 dias).",
    fields: {
      views: "Visão geral → Como as pessoas descobriram sua empresa: pessoas que visualizaram o Perfil (Pesquisa + Maps, celular + computador).",
      interactions: "Visão geral → Interações no Perfil da Empresa (já soma chamadas, chat, agendamentos, rotas e site).",
    },
    extra: {
      calls: "Aba Chamadas.",
      directions: "Aba Orientações (rotas).",
      website_clicks: "Aba Cliques no website.",
      chat_clicks: "Aba Cliques no chat.",
      bookings: "Aba Agendamentos.",
    },
    note: "O Google não informa seguidores, alcance nem cliques gerais. Como Interações já inclui o site, não some os cliques de novo.",
  },
};

export const hintFor = (network: string, field: HintField): string | undefined => COLLECT_HINTS[network]?.fields[field];
