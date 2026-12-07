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
    navigator.serviceWorker.register("/sw.js").then((r) => r.pushManager.getSubscription()).then((s) => setState(s ? "on" : "off")).catch(() => setState("unsupported"));
  }, []);
  if (!KEY || state === "loading") return null;
  if (state === "unsupported") return <span className="text-xs text-slate-500" title="No iPhone, instale o app (Compartilhar → Adicionar à Tela de Início) para receber alertas.">🔕 Alertas indisponíveis neste navegador</span>;
  if (state === "denied") return <span className="text-xs text-slate-500">🔕 Notificações bloqueadas no navegador (libere nas permissões do site)</span>;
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
      <button type="button" onClick={toggle} className="btn btn-ghost !py-1 text-xs">{state === "on" ? "🔔 Alertas de prazo ligados (desligar)" : "🔔 Ativar alertas de prazo"}</button>
      {msg && <span className="text-xs text-red-700">{msg}</span>}
    </span>
  );
}
