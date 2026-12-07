"use client";
import { useEffect, useState } from "react";
import { removeSubscription, saveSubscription } from "@/app/(app)/tarefas/push-actions";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const toKey = (b64: string) => { const p = "=".repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

/** Botão para ligar/desligar os alertas de prazo (notificação push) neste aparelho. */
export default function PushToggle() {
  const [state, setState] = useState<"loading" | "unsupported" | "off" | "on" | "denied">("loading");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setState("unsupported"); return; }
    if (Notification.permission === "denied") { setState("denied"); return; }
    navigator.serviceWorker.register("/sw.js").then((r) => r.pushManager.getSubscription()).then((s) => { setState(s ? "on" : "off"); if (s) void saveSubscription(s.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }); }).catch(() => setState("unsupported"));
  }, []);
  if (!KEY || state === "loading") return null;
  if (state === "unsupported") return <span className="text-sm text-white/60" title="Alertas indisponíveis neste navegador. No iPhone, instale o app (Compartilhar → Adicionar à Tela de Início).">🔕</span>;
  if (state === "denied") return <span className="text-sm text-white/60" title="Notificações bloqueadas no navegador: libere nas permissões do site.">🔕 Bloqueado</span>;
  async function toggle() {
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (state === "on") {
        const s = await reg.pushManager.getSubscription();
        if (s) { await removeSubscription(s.endpoint); await s.unsubscribe(); }
        setState("off"); return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(KEY!) });
      const j = s.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const r = await saveSubscription(j);
      if (!r.ok) { setMsg(r.error ?? "Não foi possível ativar."); await s.unsubscribe(); return; }
      setState("on");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível ativar."); }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={toggle} className="whitespace-nowrap rounded-lg border border-white/20 px-3 py-1.5 text-sm text-white/90 hover:bg-surface/10" title={state === "on" ? "Alertas de prazo ligados neste aparelho. Clique para desligar." : "Receber alertas de prazos atrasados ou vencendo"}>{state === "on" ? "🔔 Alertas ligados" : "🔔 Ativar alertas"}</button>
      {msg && <span className="text-xs text-red-300">{msg}</span>}
    </span>
  );
}
