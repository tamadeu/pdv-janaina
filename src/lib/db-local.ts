import Dexie, { type Table } from "dexie";
import { TABELAS, type Linhas, type Mudancas, type Tabela } from "./dominio";

/**
 * Banco do aparelho. Toda tela lê e grava aqui; o Postgres recebe depois, pela sincronização.
 * `pendentes` aponta as linhas que ainda não subiram.
 */
class BancoLocal extends Dexie {
  produtos!: Table<Linhas["produtos"], string>;
  clientes!: Table<Linhas["clientes"], string>;
  vendas!: Table<Linhas["vendas"], string>;
  itens!: Table<Linhas["itens"], string>;
  movimentos!: Table<Linhas["movimentos"], string>;
  pagamentos!: Table<Linhas["pagamentos"], string>;
  encomendas!: Table<Linhas["encomendas"], string>;
  pedidos!: Table<Linhas["pedidos"], string>;
  configuracoes!: Table<Linhas["configuracoes"], string>;
  pendentes!: Table<{ tabela: Tabela; id: string }, [Tabela, string]>;
  /** `enviada` é 0 ou 1 porque o IndexedDB não indexa booleano. */
  imagens!: Table<{ id: string; bytes: ArrayBuffer; enviada: 0 | 1 }, string>;
  meta!: Table<{ chave: string; valor: unknown }, string>;

  constructor() {
    super("pdv-janaina");
    this.version(1).stores({
      produtos: "id",
      clientes: "id",
      vendas: "id, criadoEm, clienteId, numero",
      itens: "id, vendaId, criadoEm",
      movimentos: "id, produtoId, vendaId",
      pagamentos: "id, criadoEm, clienteId, vendaId",
      pendentes: "[tabela+id]",
      meta: "chave",
    });
    this.version(2)
      .stores({ imagens: "id, enviada" })
      .upgrade((tx) => tx.table("produtos").toCollection().modify((p) => void (p.imagemId ??= null)));
    // Zera o cursor: a versão anterior ignorava esta tabela e pode já ter passado por ela.
    this.version(3)
      .stores({ configuracoes: "id" })
      .upgrade((tx) => tx.table("meta").delete("cursor"));
    // Mesmo motivo da versão 3.
    this.version(4)
      .stores({ encomendas: "id, clienteId" })
      .upgrade((tx) => tx.table("meta").delete("cursor"));
    this.version(5)
      .stores({ pedidos: "id" })
      .upgrade((tx) => tx.table("meta").delete("cursor"));
  }
}

export const db = new BancoLocal();
export const todas = () => [...TABELAS.map((t) => db.table(t)), db.pendentes];

export const contarPendentes = async () =>
  (await db.pendentes.count()) + (await db.imagens.where("enviada").equals(0).count());

export async function lerMeta<T>(chave: string, padrao: T): Promise<T> {
  return ((await db.meta.get(chave))?.valor as T) ?? padrao;
}
export const gravarMeta = (chave: string, valor: unknown) => db.meta.put({ chave, valor });

/**
 * Grava as linhas e as marca para envio, tudo ou nada.
 * O carimbo sempre avança, mesmo que o relógio do celular volte: é ele que decide qual versão vale.
 */
export async function gravar(mudancas: Mudancas) {
  await db.transaction("rw", todas(), async () => {
    for (const tabela of TABELAS) {
      const linhas = mudancas[tabela];
      if (!linhas?.length) continue;
      const atuais = await db.table(tabela).bulkGet(linhas.map((l) => l.id));
      const novas = linhas.map((linha, i) => {
        const anterior = atuais[i] ? Date.parse(atuais[i].atualizadoEm) : 0;
        return { ...linha, atualizadoEm: new Date(Math.max(Date.now(), anterior + 1)).toISOString() };
      });
      await db.table(tabela).bulkPut(novas);
      await db.pendentes.bulkPut(linhas.map((l) => ({ tabela, id: l.id })));
    }
  });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("pdv:gravou"));
}
