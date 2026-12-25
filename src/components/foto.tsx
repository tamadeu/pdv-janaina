"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Camera, Images, Package, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db-local";
import { reduzirFoto } from "@/lib/foto";
import { cn } from "@/lib/utils";

/** Uma URL por foto enquanto o app está aberto; as fotos nunca mudam, então serve para sempre. */
const urls = new Map<string, string>();

async function urlDaFoto(id: string) {
  const imagem = await db.imagens.get(id);
  if (!imagem) return null;
  let url = urls.get(id);
  if (!url) urls.set(id, (url = URL.createObjectURL(new Blob([imagem.bytes], { type: "image/jpeg" }))));
  return url;
}

const Quadro = ({ url, nome, className }: { url?: string | null; nome?: string; className?: string }) => (
  <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground", className)}>
    {url ? (
      // eslint-disable-next-line @next/next/no-img-element -- a foto vem do IndexedDB, o otimizador do Next não a alcança
      <img src={url} alt={nome ? `Foto de ${nome}` : ""} decoding="async" className={cn("size-full", nome ? "bg-card object-contain" : "object-cover")} />
    ) : (
      <Package className="size-6 opacity-60" aria-hidden />
    )}
  </span>
);

/** Com `nome`, mostra a foto inteira; sem, uma miniatura recortada. */
export function FotoProduto({ id, nome, className }: { id: string | null; nome?: string; className?: string }) {
  const lida = useLiveQuery(() => (id ? urlDaFoto(id) : null), [id]);
  return <Quadro url={id ? (urls.get(id) ?? lida) : null} nome={nome} className={className} />;
}

export function CampoFoto({ rotulo = "Foto do produto", imagemId, foto, onFoto, onTirar }: { rotulo?: string; imagemId: string | null; foto?: ArrayBuffer; onFoto: (f: ArrayBuffer) => void; onTirar: () => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<string>();
  const [lendo, setLendo] = useState(false);
  useEffect(() => () => void (previa && URL.revokeObjectURL(previa)), [previa]);

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setLendo(true);
    try {
      const reduzida = await reduzirFoto(arquivo);
      setPrevia(URL.createObjectURL(new Blob([reduzida], { type: "image/jpeg" })));
      onFoto(reduzida);
    } catch {
      toast.error("Não foi possível abrir essa imagem. Escolha uma foto em JPG ou PNG.");
    } finally {
      setLendo(false);
    }
  }

  const tem = !!foto || !!imagemId;
  return (
    <div role="group" aria-label={rotulo} className="flex items-center gap-4">
      {foto ? <Quadro url={previa} className="size-32" /> : <FotoProduto id={imagemId} className="size-32" />}
      <div className="grid flex-1 gap-2">
        <Button type="button" variant="secondary" disabled={lendo} onClick={() => camera.current?.click()}><Camera /> Tirar foto</Button>
        <Button type="button" variant="secondary" disabled={lendo} onClick={() => galeria.current?.click()}><Images /> Galeria</Button>
        {tem && <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={onTirar}><Trash2 /> Remover foto</Button>}
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={escolher} />
      <input ref={galeria} type="file" accept="image/*" hidden onChange={escolher} />
    </div>
  );
}
