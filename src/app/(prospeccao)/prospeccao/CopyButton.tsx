"use client";
import { useState } from "react";

/** Copia o texto (mensagem pronta) para a área de transferência. */
export default function CopyButton({ text, label = "Copiar mensagem" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost !px-3 !py-1 text-xs"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { window.prompt("Copie a mensagem:", text); }
      }}
    >
      {done ? "Copiado ✓" : label}
    </button>
  );
}
