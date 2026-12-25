import { useSyncExternalStore } from "react";
import { desligarAvisos } from "./avisos";
import { db, gravarMeta, lerMeta, todas } from "./db-local";
import { TABELAS, type Mudancas, type RespostaSync } from "./dominio";

export type EstadoSync = "parado" | "enviando" | "sem-conexao" | "sessao" | "erro";
let estado: EstadoSync = "parado";
const ouvintes = new Set<() => void>();
const mudar = (e: EstadoSync) => {
  estado = e;
  ouvintes.forEach((f) => f());
};
export const useEstadoSync = () =>
  useSyncExternalStore(
    (f) => (ouvintes.add(f), () => void ouvintes.delete(f)),
    () => estado,
    () => "parado" as EstadoSync,
  );

const LOTE = 400;

/** Próximo lote na ordem das tabelas, para que o pai nunca suba depois do filho. */
export async function montarLote(): Promise<Mudancas> {
  const pendentes = await db.pendentes.toArray();
  const lote: Mudancas = {};
  let vagas = LOTE;
  for (const tabela of TABELAS) {
    const ids = pendentes.filter((p) => p.tabela === tabela).slice(0, vagas).map((p) => p.id);
    if (!ids.length) continue;
    vagas -= ids.length;
    lote[tabela] = (await db.table(tabela).bulkGet(ids)).filter(Boolean) as never;
    if (vagas <= 0) break;
  }
  return lote;
}

/** Tira da fila o que subiu, a não ser que a linha tenha mudado enquanto subia. */
export async function confirmarLote(lote: Mudancas) {
  await db.transaction("rw", todas(), async () => {
    for (const tabela of TABELAS)
      for (const enviada of lote[tabela] ?? []) {
        const atual = await db.table(tabela).get(enviada.id);
        if (!atual || atual.atualizadoEm === enviada.atualizadoEm) await db.pendentes.delete([tabela, enviada.id]);
      }
  });
}

/** Vale a versão mais nova, a mesma regra do servidor. */
export async function aplicarRecebidas(mudancas: Mudancas) {
  await db.transaction("rw", todas(), async () => {
    for (const tabela of TABELAS) {
      const linhas = mudancas[tabela];
      if (!linhas?.length) continue;
      const atuais = await db.table(tabela).bulkGet(linhas.map((l) => l.id));
      const novas = linhas.filter((l, i) => !atuais[i] || l.atualizadoEm > atuais[i].atualizadoEm);
      await db.table(tabela).bulkPut(novas);
      await db.pendentes.bulkDelete(novas.map((l) => [tabela, l.id] as [typeof tabela, string]));
    }
  });
}

class SessaoVencida extends Error {}

async function imagensEmUso() {
  const ids = [
    ...(await db.produtos.toArray()).map((p) => p.imagemId),
    ...(await db.configuracoes.toArray()).map((c) => c.logoId),
  ];
  return new Set(ids.filter((i) => i !== null));
}

/**
 * Fotos vão depois dos dados: com sinal ruim, a venda não espera por elas.
 * Uma foto recusada não impede as outras; o erro aparece no fim.
 */
async function sincronizarImagens() {
  let falha: Error | null = null;
  const buscar = async (id: string, opcoes?: RequestInit) => {
    const r = await fetch(`/api/imagens/${id}`, { ...opcoes, signal: AbortSignal.timeout(60_000) });
    if (r.status === 401) throw new SessaoVencida();
    // 404 ao baixar: o outro aparelho ainda não terminou de enviar. Tenta na próxima rodada.
    if (!r.ok && r.status !== 404) falha = new Error(`imagem ${r.status}`);
    return r;
  };

  const usadas = await imagensEmUso();
  for (const id of await db.imagens.where("enviada").equals(0).primaryKeys()) {
    const imagem = await db.imagens.get(id);
    if (!imagem) continue;
    const r = await buscar(id, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: imagem.bytes });
    if (r.ok) await db.imagens.update(id, { enviada: 1 });
  }

  const locais = new Set(await db.imagens.toCollection().primaryKeys());
  const faltam = [...usadas].filter((id) => !locais.has(id));
  for (let i = 0; i < faltam.length; i += 4)
    await Promise.all(
      faltam.slice(i, i + 4).map(async (id) => {
        const r = await buscar(id);
        if (r.ok) await db.imagens.put({ id, bytes: await r.arrayBuffer(), enviada: 1 });
      }),
    );

  // Libera espaço no aparelho: fotos trocadas continuam no servidor.
  await db.transaction("rw", db.produtos, db.configuracoes, db.imagens, async () => {
    const emUso = await imagensEmUso();
    await db.imagens.where("enviada").equals(1).filter((i) => !emUso.has(i.id)).delete();
  });
  if (falha) throw falha;
}

async function rodada() {
  for (;;) {
    const lote = await montarLote();
    const enviadas = TABELAS.reduce((n, t) => n + (lote[t]?.length ?? 0), 0);
    const cursor = await lerMeta("cursor", 0);
    const r = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cursor, mudancas: lote }),
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 401) throw new SessaoVencida();
    if (!r.ok) throw new Error(`sync ${r.status}`);
    const resposta = (await r.json()) as RespostaSync;
    await confirmarLote(lote);
    await aplicarRecebidas(resposta.mudancas);
    await gravarMeta("cursor", resposta.cursor);
    if (!resposta.mais && enviadas < LOTE) break;
  }
  await gravarMeta("ultimaSync", new Date().toISOString());
  await sincronizarImagens();
}

let repetir = false;
export async function sincronizar(): Promise<void> {
  if (estado === "enviando") {
    repetir = true;
    return;
  }
  if (!(await lerMeta("logado", false))) return;
  if (!navigator.onLine) return mudar("sem-conexao");
  mudar("enviando");
  try {
    // Uma aba por vez.
    await navigator.locks.request("pdv-sync", rodada);
    mudar("parado");
  } catch (e) {
    if (e instanceof SessaoVencida) mudar("sessao");
    else if (e instanceof TypeError || (e instanceof DOMException && ["TimeoutError", "AbortError"].includes(e.name))) mudar("sem-conexao");
    else {
      console.error(e);
      mudar("erro");
    }
    repetir = false;
    return;
  }
  if (repetir) {
    repetir = false;
    return sincronizar();
  }
}

export function iniciarSync() {
  let espera: ReturnType<typeof setTimeout>;
  const logo = () => {
    clearTimeout(espera);
    espera = setTimeout(sincronizar, 400);
  };
  const caiu = () => mudar("sem-conexao");
  const voltou = () => document.visibilityState === "visible" && logo();
  window.addEventListener("pdv:gravou", logo);
  window.addEventListener("online", logo);
  window.addEventListener("offline", caiu);
  document.addEventListener("visibilitychange", voltou);
  const relogio = setInterval(logo, 60_000);
  logo();
  return () => {
    clearTimeout(espera);
    clearInterval(relogio);
    window.removeEventListener("pdv:gravou", logo);
    window.removeEventListener("online", logo);
    window.removeEventListener("offline", caiu);
    document.removeEventListener("visibilitychange", voltou);
  };
}

export async function entrar(senha: string): Promise<string | null> {
  let r: Response;
  try {
    r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ senha }),
    });
  } catch {
    return "Sem conexão. O primeiro acesso precisa de internet.";
  }
  if (r.status === 401) return "Senha incorreta.";
  if (r.status === 429) return "Muitas tentativas. Espere 15 minutos.";
  if (!r.ok) return "O servidor não respondeu direito. Tente de novo daqui a pouco.";
  await gravarMeta("logado", true);
  mudar("parado");
  void navigator.storage?.persist?.();
  void sincronizar();
  return null;
}

/** Apaga os dados deste aparelho. Quem chama confere antes se há pendentes. */
export async function sair() {
  await desligarAvisos().catch(() => {});
  await fetch("/api/login", { method: "DELETE" });
  const tudo = [...todas(), db.imagens, db.meta];
  await db.transaction("rw", tudo, async () => {
    for (const t of tudo) await t.clear();
  });
  localStorage.removeItem("carrinho");
  location.replace("/");
}
