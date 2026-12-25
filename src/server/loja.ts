import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { ID_CONFIGURACAO, totalItem } from "@/lib/dominio";
import { whatsapp } from "@/lib/formato";
import { banco } from "./db";
import { configuracoes, imagens, pedidos, produtos } from "./schema";
import { travarSequencia } from "./sincronizar";

export type ProdutoDaLoja = { id: string; nome: string; categoria: string | null; unidade: string; precoCentavos: number; imagemId: string | null };
export type DadosDaLoja = { nome: string; telefone: string | null; logoId: string | null; produtos: ProdutoDaLoja[] };

const visivel = and(eq(produtos.ativo, true), eq(produtos.naLoja, true));

async function configuracaoAtiva() {
  const [c] = await banco()
    .select({ nome: configuracoes.nome, telefone: configuracoes.telefone, logoId: configuracoes.logoId })
    .from(configuracoes)
    .where(and(eq(configuracoes.id, ID_CONFIGURACAO), eq(configuracoes.lojaAtiva, true)));
  return c ?? null;
}

/** Só o que pode ser público: nada de custo, estoque ou cliente. Null com a página desligada. */
export async function lerLoja(): Promise<DadosDaLoja | null> {
  const c = await configuracaoAtiva();
  if (!c) return null;
  const lista = await banco()
    .select({ id: produtos.id, nome: produtos.nome, categoria: produtos.categoria, unidade: produtos.unidade, precoCentavos: produtos.precoCentavos, imagemId: produtos.imagemId })
    .from(produtos)
    .where(visivel)
    .orderBy(asc(produtos.nome));
  return { ...c, produtos: lista };
}

/** A foto só sai se for a logo ou de um produto visível. */
export async function lerImagemDaLoja(id: string) {
  const c = await configuracaoAtiva();
  if (!c) return null;
  if (c.logoId !== id) {
    const [p] = await banco().select({ id: produtos.id }).from(produtos).where(and(visivel, eq(produtos.imagemId, id))).limit(1);
    if (!p) return null;
  }
  return (await banco().select({ bytes: imagens.bytes }).from(imagens).where(eq(imagens.id, id)))[0]?.bytes ?? null;
}

const opcional = (max: number) => z.string().trim().max(max).transform((s) => s || null);
export const envioSchema = z.object({
  id: z.uuid(),
  nome: z.string().trim().min(2).max(100),
  telefone: z.string().trim().max(40).refine((t) => whatsapp(t) !== null),
  propriedade: opcional(100),
  municipio: opcional(100),
  observacao: opcional(500),
  desejadaPara: z.iso.date().nullable(),
  itens: z
    .array(z.object({ produtoId: z.uuid(), quantidade: z.number().int().min(1).max(100_000_000) }))
    .min(1)
    .max(100)
    .refine((l) => new Set(l.map((i) => i.produtoId)).size === l.length),
  totalVisto: z.number().int(),
});
export type Envio = z.input<typeof envioSchema>;

const MAXIMO_EM_ABERTO = 200;
export type ResultadoEnvio = { tipo: "ok"; novo: boolean; total: number } | { tipo: "fechada" | "mudou" | "lotada" };

/** Preço e nome vêm do banco, nunca do navegador. Reenviar o mesmo id não duplica. */
export async function criarPedido(envio: z.output<typeof envioSchema>): Promise<ResultadoEnvio> {
  if (!(await configuracaoAtiva())) return { tipo: "fechada" };
  const { totalVisto, itens: pedidosItens, ...dados } = envio;
  return banco().transaction(async (tx) => {
    await tx.execute(travarSequencia);
    const achados = await tx.select().from(produtos).where(and(visivel, inArray(produtos.id, pedidosItens.map((i) => i.produtoId))));
    const porId = new Map(achados.map((p) => [p.id, p]));
    const itens = pedidosItens.flatMap(({ produtoId, quantidade }) => {
      const p = porId.get(produtoId);
      return p ? [{ produtoId, nome: p.nome, unidade: p.unidade, quantidade, precoCentavos: p.precoCentavos }] : [];
    });
    const total = itens.reduce((s, i) => s + totalItem(i.precoCentavos, i.quantidade), 0);
    if (itens.length !== pedidosItens.length || total !== totalVisto) return { tipo: "mudou" };
    const [{ abertos }] = await tx.select({ abertos: count() }).from(pedidos).where(and(isNull(pedidos.atendidoEm), isNull(pedidos.recusadoEm)));
    if (abertos >= MAXIMO_EM_ABERTO) return { tipo: "lotada" };
    const agora = new Date();
    const gravados = await tx.insert(pedidos).values({ ...dados, itens, criadoEm: agora, atualizadoEm: agora }).onConflictDoNothing().returning({ id: pedidos.id });
    return { tipo: "ok", novo: gravados.length > 0, total };
  });
}
