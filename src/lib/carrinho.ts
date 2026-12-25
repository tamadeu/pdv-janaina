import { useSyncExternalStore } from "react";
import type { ItemCarrinho } from "./operacoes";
import type { Produto } from "./dominio";

export type Carrinho = { itens: ItemCarrinho[]; clienteId: string | null; descontoCentavos: number };
const VAZIO: Carrinho = { itens: [], clienteId: null, descontoCentavos: 0 };
const ouvintes = new Set<() => void>();
let atual: Carrinho | undefined;

function ler(): Carrinho {
  if (atual) return atual;
  try {
    atual = { ...VAZIO, ...JSON.parse(localStorage.getItem("carrinho") ?? "{}") };
  } catch {
    atual = VAZIO;
  }
  return atual!;
}
/** Fica no localStorage: fechar o app no meio do pedido não perde nada. */
export function mudarCarrinho(f: (c: Carrinho) => Carrinho) {
  atual = f(ler());
  try {
    localStorage.setItem("carrinho", JSON.stringify(atual));
  } catch {}
  ouvintes.forEach((o) => o());
}
export const limparCarrinho = () => mudarCarrinho(() => VAZIO);
export const useCarrinho = () =>
  useSyncExternalStore((f) => (ouvintes.add(f), () => void ouvintes.delete(f)), ler, () => VAZIO);

export function mudarItem(produtoId: string, mudanca: Partial<ItemCarrinho>) {
  mudarCarrinho((c) => ({
    ...c,
    itens: c.itens.map((i) => (i.produtoId === produtoId ? { ...i, ...mudanca } : i)).filter((i) => i.quantidade > 0),
  }));
}
export function somarProduto(p: Produto, quantidade: number) {
  mudarCarrinho((c) => {
    const existe = c.itens.find((i) => i.produtoId === p.id);
    const itens = existe
      ? c.itens.map((i) => (i === existe ? { ...i, quantidade: Math.max(0, i.quantidade + quantidade) } : i))
      : [...c.itens, { produtoId: p.id, quantidade, precoCentavos: p.precoCentavos }];
    return { ...c, itens: itens.filter((i) => i.quantidade > 0) };
  });
}
