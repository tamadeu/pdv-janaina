import { useSearchParams } from "next/navigation";

export type Rota = Record<string, string>;
const url = (rota: Rota) => {
  const q = new URLSearchParams(rota).toString();
  return q ? `/?${q}` : "/";
};
const passo = () => (window.history.state?.passo as number | undefined) ?? 0;

export function ir(rota: Rota, opcoes: { trocar?: boolean } = {}) {
  if (opcoes.trocar) window.history.replaceState({ passo: passo() }, "", url(rota));
  else window.history.pushState({ passo: passo() + 1 }, "", url(rota));
  if (!rota.g) window.scrollTo(0, 0);
}

/** Volta no histórico; se o app abriu direto nesta tela, vai para `senao`. */
export function voltar(senao: Rota = {}) {
  if (passo() > 0) window.history.back();
  else ir(senao, { trocar: true });
}

export function useRota(): Rota {
  return Object.fromEntries(useSearchParams().entries());
}

/** Gavetas também ficam no endereço, para o botão voltar do Android fechá-las. */
export function abrirGaveta(g: string, extra: Rota = {}) {
  ir({ ...Object.fromEntries(new URLSearchParams(window.location.search)), g, ...extra });
}
export function fecharGaveta() {
  const atual = Object.fromEntries(new URLSearchParams(window.location.search));
  if (!atual.g) return;
  delete atual.g;
  voltar(atual);
}
