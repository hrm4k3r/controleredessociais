"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { uploadPageArt } from "@/app/(impressos)/impressos/actions";

const MAX_SIDE = 1400;

/** Reduz a imagem (lado maior 1400 px) e converte para JPEG, para ocupar pouco espaço e carregar rápido. */
async function toJpeg(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível processar a imagem.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // PNG com fundo transparente vira branco
  ctx.drawImage(bmp, 0, 0, w, h);
  for (const q of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= 2_500_000) return blob;
  }
  throw new Error("Imagem muito grande mesmo reduzida.");
}

export default function PageArtUpload({ pageId, has }: { pageId: string; has: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr("");
    try {
      const fd = new FormData();
      fd.set("id", pageId);
      fd.set("file", new File([await toJpeg(file)], "arte.jpg", { type: "image/jpeg" }));
      const r = await uploadPageArt(fd);
      if (!r.ok) setErr(r.error); else router.refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível enviar."); }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  return (
    <div className="space-y-1">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Enviando…" : has ? "🖼 Trocar a arte" : "🖼 Anexar a arte"}
      </button>
      {err && <p className="text-xs font-medium text-red-700">{err}</p>}
    </div>
  );
}
