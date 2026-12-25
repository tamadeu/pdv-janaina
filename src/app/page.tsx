import type { Metadata } from "next";
import { Suspense } from "react";
import { App } from "@/components/app";

// O manifesto fica só aqui: na página pública, "adicionar à tela inicial" instalaria o PDV.
export const metadata: Metadata = {
  title: "PDV Janaina",
  description: "Vendas, fiado e estoque no celular",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "PDV Janaina", statusBarStyle: "default" },
};

/**
 * O app inteiro é uma página só, com a tela no endereço (/?tela=clientes).
 * Assim o service worker guarda um único HTML e nenhuma troca de tela depende da rede.
 */
export default function Pagina() {
  return (
    <Suspense>
      <App />
    </Suspense>
  );
}
