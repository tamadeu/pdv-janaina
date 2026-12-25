"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { matrizQr } from "@/lib/pix";

export function QrPix({ codigo }: { codigo: string }) {
  const { lado, escuro } = matrizQr(codigo);
  let caminho = "";
  for (let l = 0; l < lado; l++) for (let c = 0; c < lado; c++) if (escuro(l, c)) caminho += `M${c + 4} ${l + 4}h1v1h-1z`;
  return (
    <div className="grid gap-4">
      <svg viewBox={`0 0 ${lado + 8} ${lado + 8}`} role="img" aria-label="QR Code do Pix" shapeRendering="crispEdges" className="mx-auto w-full max-w-80 bg-white">
        <path d={caminho} fill="#000" />
      </svg>
      <Button size="lg" onClick={() => navigator.clipboard.writeText(codigo).then(() => toast.success("Código copiado. Cole na conversa do cliente."), () => toast.error("Não foi possível copiar."))}><Copy /> Copiar Pix copia e cola</Button>
    </div>
  );
}
