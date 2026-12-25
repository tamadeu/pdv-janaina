import { Suspense } from "react";
import { App } from "@/components/app";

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
