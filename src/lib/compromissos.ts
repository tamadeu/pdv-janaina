import { aberta, contasPorCliente, type Cliente, type Encomenda, type Pagamento, type Venda } from "./dominio";
import { dataCurta, reais } from "./formato";

/** Algo a cobrar ou a depositar numa data. */
export type Compromisso = {
  id: string;
  tipo: "parcela" | "cheque";
  data: string;
  valor: number;
  clienteId: string;
  nome: string;
  vendaId: string | null;
  detalhe: string;
};

/** Parcelas em aberto com data e cheques por depositar, do mais antigo ao mais distante. Usado no app e no servidor. */
export function listarCompromissos(dados: { vendas: Venda[]; pagamentos: Pagamento[]; clientes: Pick<Cliente, "id" | "nome">[] }, hoje: string): Compromisso[] {
  const nomes = new Map(dados.clientes.map((c) => [c.id, c.nome]));
  const lista: Compromisso[] = [];
  for (const [clienteId, conta] of contasPorCliente(dados.vendas, dados.pagamentos, hoje))
    for (const { venda, parcelas } of conta.abertas)
      for (const p of parcelas)
        if (p.aberto > 0 && p.vencimento)
          lista.push({
            id: `${venda.id}:${p.numero}`, tipo: "parcela", data: p.vencimento, valor: p.aberto, clienteId, nome: nomes.get(clienteId) ?? "Cliente", vendaId: venda.id,
            detalhe: !p.numero ? `cheque devolvido do pedido nº ${venda.numero}` : p.total > 1 ? `parcela ${p.numero} de ${p.total} do pedido nº ${venda.numero}` : `pedido nº ${venda.numero}`,
          });
  for (const p of dados.pagamentos)
    if (p.bomPara && p.clienteId && !p.depositadoEm && !p.canceladoEm)
      lista.push({ id: p.id, tipo: "cheque", data: p.bomPara, valor: p.valorCentavos, clienteId: p.clienteId, nome: nomes.get(p.clienteId) ?? "Cliente", vendaId: p.vendaId, detalhe: "cheque para depositar" });
  return lista.sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Dias corridos entre dois AAAA-MM-DD. */
export const diasAte = (data: string, hoje: string) => Math.round((Date.parse(data) - Date.parse(hoje)) / 86_400_000);

export function quando(data: string, hoje: string) {
  const d = diasAte(data, hoje);
  if (d === 0) return "hoje";
  if (d === 1) return "amanhã";
  if (d === -1) return "ontem";
  return dataCurta(data);
}

export type Entrega = { nome: string; data: string };
export function listarEntregas(encomendas: Encomenda[], clientes: Pick<Cliente, "id" | "nome">[]): Entrega[] {
  const nomes = new Map(clientes.map((c) => [c.id, c.nome]));
  return encomendas.filter(aberta).map((e) => ({ nome: nomes.get(e.clienteId) ?? "Cliente", data: e.dataEntrega })).sort((a, b) => a.data.localeCompare(b.data));
}

const contar = (n: number, um: string, varios: string) => (n ? `${n} ${n === 1 ? um : varios}` : null);

/**
 * Texto da notificação do dia, ou null se não há o que avisar.
 * Avisa o que é de hoje e de amanhã; os atrasados, só às segundas, para não virar ruído.
 */
export function resumoDoDia(compromissos: Compromisso[], entregas: Entrega[], hoje: string): { titulo: string; corpo: string; tela: string } | null {
  const perto = (c: { data: string }) => [0, 1].includes(diasAte(c.data, hoje));
  const proximos = compromissos.filter(perto);
  const entregar = entregas.filter(perto);
  const entregasAtrasadas = entregas.filter((e) => e.data < hoje).length;
  const atrasados = compromissos.filter((c) => c.data < hoje);
  const segunda = new Date(`${hoje}T12:00:00Z`).getUTCDay() === 1;
  if (!proximos.length && !entregar.length && !(segunda && atrasados.length + entregasAtrasadas)) return null;
  const linhas = [
    ...entregar.map((e) => `${e.nome}: entregar ${quando(e.data, hoje)}`),
    ...proximos.map((c) => `${c.nome}: ${reais(c.valor)}, ${c.tipo === "cheque" ? "depositar cheque" : "vence"} ${quando(c.data, hoje)}`),
  ];
  if (linhas.length > 5) linhas.splice(4, linhas.length, `e mais ${linhas.length - 4}`);
  if (atrasados.length) linhas.push(`${atrasados.length} em atraso, ${reais(atrasados.reduce((s, c) => s + c.valor, 0))}`);
  if (entregasAtrasadas) linhas.push(contar(entregasAtrasadas, "entrega atrasada", "entregas atrasadas")!);
  const partes = [contar(entregar.length, "entrega", "entregas"), contar(proximos.length, "vencimento", "vencimentos")].filter(Boolean);
  const titulo = partes.length ? `${partes.join(" e ")} entre hoje e amanhã` : "Pendências em atraso";
  return { titulo, corpo: linhas.join("\n"), tela: proximos.length || (!entregar.length && atrasados.length) ? "vencimentos" : "encomendas" };
}
