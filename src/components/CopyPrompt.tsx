"use client";
import { useState } from "react";

/** Copia um pedido pronto para colar numa conversa com o Claude; mostra o texto para conferência. */
export default function CopyPrompt({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 3000); } catch { window.prompt("Copie o pedido:", text); }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-accent" onClick={copy}>{copied ? "Copiado ✔" : "Copiar pedido"}</button>
        <a className="btn btn-ghost" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Abrir o Claude</a>
      </div>
      <details className="text-sm"><summary className="cursor-pointer text-accent">Ver o pedido</summary><textarea readOnly value={text} rows={12} className="input mt-2 font-mono text-xs" /></details>
    </div>
  );
}
