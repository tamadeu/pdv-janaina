import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Mudancas, Produto } from "@/lib/dominio";
import { esquemas } from "@/lib/dominio";
import { banco } from "@/server/db";
import { enviar, receber } from "@/server/sincronizar";

const url = process.env.TEST_DATABASE_URL;

const produto = (nome: string, atualizadoEm: string, id: string = crypto.randomUUID()): Produto => ({
  id, criadoEm: "2026-01-01T00:00:00.000Z", atualizadoEm, nome, codigo: null, categoria: null, unidade: "un",
  precoCentavos: 100, custoCentavos: 50, estoqueMinimo: 0, imagemId: null, ativo: true,
});
/** Como chega no aparelho, depois do JSON. */
const pedir = async (cursor: number, pagina?: number) => JSON.parse(JSON.stringify(await enviar(cursor, pagina))) as Awaited<ReturnType<typeof enviar>>;

describe.skipIf(!url)("sincronização no Postgres", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    await banco().execute(sql`drop schema public cascade`);
    await banco().execute(sql`create schema public`);
    await banco().execute(sql`drop schema if exists drizzle cascade`);
    await migrate(banco(), { migrationsFolder: "drizzle" });
  });

  it("vale a versão mais nova e reenviar não muda nada", async () => {
    const novo = produto("Novo", "2026-01-02T00:00:00.000Z");
    await receber({ produtos: [novo] });
    const a = await pedir(0);
    await receber({ produtos: [novo] });
    await receber({ produtos: [{ ...novo, nome: "Velho", atualizadoEm: "2026-01-01T00:00:00.000Z" }] });
    expect((await pedir(a.cursor)).mudancas).toEqual({});
    expect(a.mudancas.produtos).toEqual([novo]);
    expect(() => esquemas.produtos.parse(a.mudancas.produtos![0])).not.toThrow();
  });

  it("paginação entrega todas as linhas, uma vez cada", async () => {
    const { cursor } = await pedir(0);
    const hora = "2026-01-01T00:00:00.000Z";
    const ps = Array.from({ length: 7 }, (_, i) => produto(`P${i}`, hora));
    const mov = (p: Produto) => ({ id: crypto.randomUUID(), criadoEm: hora, atualizadoEm: hora, produtoId: p.id, vendaId: null, tipo: "entrada" as const, quantidade: 1000, custoCentavos: null, observacao: null });
    const lote: Mudancas = { produtos: ps, movimentos: ps.map(mov) };
    await receber(lote);
    const vistos: string[] = [];
    let c = cursor;
    for (let mais = true; mais; ) {
      const r = await pedir(c, 3);
      vistos.push(...Object.values(r.mudancas).flat().map((l) => l.id));
      c = r.cursor;
      mais = r.mais;
    }
    expect(vistos.sort()).toEqual([...ps, ...lote.movimentos!].map((l) => l.id).sort());
  });

  it("lote com erro não grava pela metade", async () => {
    const { cursor } = await pedir(0);
    const p = produto("Órfão", "2026-01-01T00:00:00.000Z");
    await expect(receber({ produtos: [p], movimentos: [{ id: crypto.randomUUID(), criadoEm: p.criadoEm, atualizadoEm: p.criadoEm, produtoId: crypto.randomUUID(), vendaId: null, tipo: "ajuste", quantidade: 1, custoCentavos: null, observacao: null }] })).rejects.toThrow();
    expect((await pedir(cursor)).mudancas).toEqual({});
  });
});
