import type { Metadata } from "next";
import { headers } from "next/headers";
import { Loja } from "@/components/loja";
import { lerLoja } from "@/server/loja";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const loja = await lerLoja();
  if (!loja) return { title: "Pedidos" };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const base = host ? new URL(`${h.get("x-forwarded-proto") ?? "http"}://${host}`) : undefined;
  const description = "Escolha os produtos e envie seu pedido.";
  return {
    title: loja.nome,
    description,
    metadataBase: base,
    // É o que o WhatsApp mostra quando o link é enviado.
    openGraph: { title: loja.nome, description, type: "website", locale: "pt_BR", images: loja.logoId ? [`/api/loja/imagens/${loja.logoId}`] : [] },
  };
}

export default async function PaginaDaLoja() {
  const loja = await lerLoja();
  if (!loja)
    return (
      <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-2 p-6">
        <h1 className="text-3xl font-bold">Pedidos fechados</h1>
        <p className="text-lg text-muted-foreground">Esta página não está recebendo pedidos agora. Fale direto com quem mandou o link.</p>
      </main>
    );
  return <Loja {...loja} />;
}
