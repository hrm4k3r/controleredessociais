# Google Analytics (GA4): integração

Coleta, por semana (segunda a domingo), os números do site de cada cliente e guarda um retrato completo: usuários, sessões, páginas vistas, engajamento, rejeição, tempo médio, eventos e conversões, com a comparação com a semana anterior e as quebras por dia, hora, aparelho, canal, origem/mídia, página de entrada, páginas mais vistas, novos x recorrentes, país, cidade, sistema operacional, navegador e evento. A tela traz leituras prontas (horário de pico, dia forte, peso do celular, origem principal). Somente leitura.

## Configuração (uma vez)
1. Google Cloud (projeto Rixxer Hub): ativar **Google Analytics Data API** e **Google Analytics Admin API**.
2. Tela de consentimento → Acesso a dados: adicionar o escopo `https://www.googleapis.com/auth/analytics.readonly`.
3. Cliente OAuth (o mesmo do YouTube): adicionar o redirecionamento `https://hub.rixxer.com.br/api/ga/callback`.
4. Migração `20261208000008_google_analytics.sql` no Supabase.
5. Variáveis: as mesmas `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (opcional `GA_REDIRECT_URI`).

## Uso
1. Em cada cliente, convidar o e-mail do Google que vai conectar como **Leitor ou superior** na propriedade GA4.
2. Cadastros → Ligar contas → Google Analytics: **Conectar** (uma conexão serve para todos) e escolher a propriedade de cada cliente (a mesma propriedade não pode ficar em dois clientes).
3. Desempenho → Site (Analytics): escolher a semana e clicar em **Buscar** (um cliente ou todos). Cada semana buscada fica guardada.

## Observações
- Só GA4 (o Universal Analytics foi desligado pelo Google).
- Horas e dias seguem o fuso configurado na propriedade do Google Analytics.
- Semana em andamento aparece parcial; busque de novo depois do domingo para fechar os números.
- Propriedades sem eventos-chave configurados não mostram conversões.

## Coleta automática
Toda segunda-feira, 08:00 em São Paulo, o cron diário de alertas (`/api/cron/task-alerts`, 11:00 UTC) também busca o retrato da semana que acabou de fechar de todas as propriedades ligadas. O resultado aparece no campo `analytics` da resposta do cron. O botão **Buscar** continua valendo para refazer ou para semanas antigas. (Não foi criado um terceiro cron porque o plano permite só dois.)
