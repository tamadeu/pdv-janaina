import { asc, getTableColumns, gt, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { TABELAS, type Mudancas, type RespostaSync, type Tabela } from "@/lib/dominio";
import { banco } from "./db";
import * as s from "./schema";

const tabelas = { produtos: s.produtos, clientes: s.clientes, vendas: s.vendas, itens: s.itens, movimentos: s.movimentos, pagamentos: s.pagamentos, encomendas: s.encomendas, pedidos: s.pedidos, configuracoes: s.configuracoes };
const PAGINA = 1000;

const paraBanco = (linha: object) =>
  Object.fromEntries(Object.entries(linha).map(([k, v]) => [k, k.endsWith("Em") && v ? new Date(v) : v]));

/** Toda gravação numerada por `sync_seq` passa por aqui, uma por vez: veja `receber`. */
export const travarSequencia = sql`select pg_advisory_xact_lock(7203)`;

export async function receber(mudancas: Mudancas) {
  if (!TABELAS.some((t) => mudancas[t]?.length)) return;
  await banco().transaction(async (tx) => {
    // Uma gravação por vez: garante que seq menor nunca apareça depois de seq maior,
    // senão um aparelho poderia avançar o cursor e pular a linha.
    await tx.execute(travarSequencia);
    for (const nome of TABELAS) {
      const linhas = mudancas[nome];
      if (!linhas?.length) continue;
      const tabela = tabelas[nome] as PgTable & typeof s.produtos;
      const colunas = getTableColumns(tabela);
      const set = Object.fromEntries(
        Object.entries(colunas)
          .filter(([k]) => !["id", "criadoEm", "seq"].includes(k))
          .map(([k, c]) => [k, sql`excluded.${sql.identifier(c.name)}`]),
      );
      await tx
        .insert(tabela)
        .values(linhas.map(paraBanco) as never)
        .onConflictDoUpdate({
          target: tabela.id,
          set: { ...set, seq: sql`nextval('sync_seq')` },
          setWhere: sql`excluded.atualizado_em > ${tabela.atualizadoEm}`,
        });
    }
  });
}

export async function enviar(cursor: number, pagina = PAGINA): Promise<RespostaSync> {
  const lidas = await banco().transaction(
    async (tx) => {
      const r = {} as Record<Tabela, { seq: number }[]>;
      for (const nome of TABELAS) {
        const t = tabelas[nome] as typeof s.produtos;
        r[nome] = await tx.select().from(t).where(gt(t.seq, cursor)).orderBy(asc(t.seq)).limit(pagina);
      }
      return r;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  // Tabela que encheu a página pode ter mais: ninguém passa do ponto em que ela parou.
  let corte = Infinity;
  let maior = cursor;
  for (const nome of TABELAS) {
    const ultima = lidas[nome].at(-1)?.seq;
    if (ultima === undefined) continue;
    maior = Math.max(maior, ultima);
    if (lidas[nome].length === pagina) corte = Math.min(corte, ultima);
  }
  const mudancas: Record<string, unknown[]> = {};
  for (const nome of TABELAS) {
    const linhas = lidas[nome].filter((l) => l.seq <= corte);
    if (linhas.length) mudancas[nome] = linhas.map((l) => ({ ...l, seq: undefined }));
  }
  // As datas viram ISO quando a resposta é convertida em JSON.
  return { cursor: Math.min(corte, maior), mudancas: mudancas as Mudancas, mais: corte !== Infinity };
}
