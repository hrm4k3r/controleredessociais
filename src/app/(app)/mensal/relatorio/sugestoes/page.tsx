import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { one } from "@/lib/params";
import { addMonths, fmtMes, isMonthISO } from "@/lib/monthly";
import SugestoesClient from "./SugestoesClient";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export default async function Sugestoes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const clientId = one(sp.cliente);
  const month = one(sp.mes);
  if (!clientId || !isMonthISO(month)) notFound();
  const sb = await createClient();
  const { data: client } = await sb.from("clients").select("id,name").eq("id", clientId).maybeSingle();
  if (!client) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/mensal/relatorio?mes=${month}`} className="text-sm text-accent underline">← Voltar ao relatório mensal</Link>
      <div>
        <h1 className="page-title">Sugestões com IA — {client.name as string}</h1>
        <p className="capitalize text-slate-600">Resultado de {fmtMes(month)} → plano de {fmtMes(addMonths(month, 1))}</p>
      </div>
      <SugestoesClient clientId={clientId} month={month} hasKey={!!process.env.ANTHROPIC_API_KEY} />
    </div>
  );
}
