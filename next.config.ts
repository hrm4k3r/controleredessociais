import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Importação de CSV (Prospecção): o padrão de 1 MB para Server Actions é menor que o limite de 2 MB do arquivo.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  serverExternalPackages: ["exceljs"],
  // fontes do relatório lidas via fs: garantir que entram no bundle serverless da Vercel
  outputFileTracingIncludes: { "/**": ["./src/assets/fonts/**/*"] },
};

export default nextConfig;
