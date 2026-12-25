import { toast } from "sonner";
import { mudarCarrinho, trocarCarrinho, type Carrinho } from "@/lib/carrinho";
import { db } from "@/lib/db-local";
import { ir } from "@/lib/rota";

/** Abre um pedido pronto. Se havia outro em aberto, dá para trazê-lo de volta. */
export function abrirNoPedido(novo: Partial<Carrinho>) {
  const anterior = trocarCarrinho(novo);
  ir({ tela: "pedido" });
  if (anterior) toast("O pedido que estava aberto foi trocado.", { duration: 8000, action: { label: "Desfazer", onClick: () => mudarCarrinho(() => anterior) } });
}

/** Mesmos produtos e quantidades de uma venda, com os preços de hoje. */
export async function repetirPedido(vendaId: string) {
  const venda = await db.vendas.get(vendaId);
  const itens = await db.itens.where("vendaId").equals(vendaId).toArray();
  const produtos = await db.produtos.bulkGet(itens.map((i) => i.produtoId));
  const fora = itens.filter((_, n) => !produtos[n]?.ativo).map((i) => i.nome);
  const novos = itens.flatMap((i, n) => {
    const p = produtos[n];
    return p?.ativo ? [{ produtoId: p.id, quantidade: i.quantidade, precoCentavos: p.precoCentavos }] : [];
  });
  if (!novos.length) return void toast.error("Os produtos desse pedido não estão mais à venda.");
  abrirNoPedido({ itens: novos, clienteId: venda?.clienteId ?? null });
  if (fora.length) toast.warning(`Ficou de fora, porque não está à venda: ${fora.join(", ")}.`, { duration: 8000 });
}
