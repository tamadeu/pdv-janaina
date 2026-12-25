import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "vitest";
import { lerConfiguracao } from "@/lib/configuracao";
import { contarPendentes, db, lerMeta } from "@/lib/db-local";

it("aparelho na versão 2 atualiza sem perder dados nem fila, e baixa tudo de novo", async () => {
  const antigo = new Dexie("pdv-janaina");
  antigo.version(2).stores({
    produtos: "id", clientes: "id", vendas: "id, criadoEm, clienteId, numero", itens: "id, vendaId, criadoEm",
    movimentos: "id, produtoId, vendaId", pagamentos: "id, criadoEm, clienteId, vendaId", pendentes: "[tabela+id]", meta: "chave", imagens: "id, enviada",
  });
  await antigo.table("vendas").add({ id: "v", criadoEm: "x", numero: 3 });
  await antigo.table("pendentes").add({ tabela: "vendas", id: "v" });
  await antigo.table("meta").bulkAdd([{ chave: "cursor", valor: 50 }, { chave: "logado", valor: true }]);
  antigo.close();

  expect(await db.vendas.count()).toBe(1);
  expect(await contarPendentes()).toBe(1);
  expect(await lerMeta("logado", false)).toBe(true);
  expect(await lerMeta("cursor", 0)).toBe(0);
  expect((await lerConfiguracao()).nome).toBe("Janaina");
});
