import { and, eq, isNull, lt, or } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { listarCompromissos, listarEntregas, resumoDoDia } from "@/lib/compromissos";
import type { Encomenda, Pagamento, Venda } from "@/lib/dominio";
import { banco } from "./db";
import { clientes, encomendas, inscricoes, pagamentos, segredos, vendas } from "./schema";

type Inscricao = typeof inscricoes.$inferSelect;

/** Par de chaves que identifica este servidor nos serviços de push. Criado uma vez e guardado no banco. */
export async function chavesPush(): Promise<{ publicKey: string; privateKey: string }> {
  const ler = async () => (await banco().select().from(segredos).where(eq(segredos.chave, "vapid")))[0]?.valor;
  let valor = await ler();
  if (!valor) {
    await banco().insert(segredos).values({ chave: "vapid", valor: JSON.stringify(generateVAPIDKeys()) }).onConflictDoNothing();
    valor = await ler();
  }
  return JSON.parse(valor!);
}

/** Devolve false quando o aparelho não existe mais (e o esquece). Outras falhas são lançadas. */
export async function enviarAviso(i: Inscricao, aviso: { titulo: string; corpo: string; tela?: string }) {
  const { publicKey, privateKey } = await chavesPush();
  try {
    await sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, JSON.stringify(aviso), {
      vapidDetails: { subject: i.origem, publicKey, privateKey },
      TTL: 12 * 3600,
      timeout: 15_000,
    });
    return true;
  } catch (e) {
    if (e instanceof WebPushError && [404, 410].includes(e.statusCode)) {
      await banco().delete(inscricoes).where(eq(inscricoes.endpoint, i.endpoint));
      return false;
    }
    throw e;
  }
}

/** Data e hora no fuso do aparelho; o servidor costuma rodar em UTC. */
export function relogio(fuso: string, agora: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(agora).map((x) => [x.type, x.value]),
  );
  return { hoje: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

export async function avisarVencimentos(agora = new Date(), enviar = enviarAviso) {
  for (const i of await banco().select().from(inscricoes)) {
    const { hoje, hora } = relogio(i.fuso, agora);
    if (hora < i.hora) continue;
    // Marca antes de enviar: com duas instâncias do servidor, só uma ganha o dia.
    const [minha] = await banco()
      .update(inscricoes)
      .set({ ultimoDia: hoje })
      .where(and(eq(inscricoes.endpoint, i.endpoint), or(isNull(inscricoes.ultimoDia), lt(inscricoes.ultimoDia, hoje))))
      .returning();
    if (!minha) continue;
    try {
      const dados = {
        vendas: JSON.parse(JSON.stringify(await banco().select().from(vendas).where(isNull(vendas.canceladaEm)))) as Venda[],
        pagamentos: JSON.parse(JSON.stringify(await banco().select().from(pagamentos).where(isNull(pagamentos.canceladoEm)))) as Pagamento[],
        clientes: await banco().select({ id: clientes.id, nome: clientes.nome }).from(clientes),
      };
      const abertas = JSON.parse(JSON.stringify(await banco().select().from(encomendas).where(and(isNull(encomendas.entregueEm), isNull(encomendas.canceladaEm))))) as Encomenda[];
      const aviso = resumoDoDia(listarCompromissos(dados, hoje), listarEntregas(abertas, dados.clientes), hoje);
      if (aviso) await enviar(i, aviso);
    } catch (e) {
      console.error("aviso não enviado, tenta de novo em 5 minutos", e);
      await banco().update(inscricoes).set({ ultimoDia: i.ultimoDia }).where(eq(inscricoes.endpoint, i.endpoint));
    }
  }
}

/** Avisa todos os aparelhos de um pedido que acabou de chegar. */
export async function avisarPedido(nome: string, valor: string) {
  for (const i of await banco().select().from(inscricoes))
    await enviarAviso(i, { titulo: `Pedido novo de ${nome}`, corpo: `${valor}. Toque para abrir.`, tela: "pedidos" }).catch((e) => console.error("aviso de pedido", e));
}

const global_ = globalThis as unknown as { avisos?: NodeJS.Timeout };
export function iniciarAvisosDiarios() {
  clearInterval(global_.avisos);
  const rodar = () => void avisarVencimentos().catch((e) => console.error("avisos", e));
  global_.avisos = setInterval(rodar, 5 * 60_000);
  rodar();
}
