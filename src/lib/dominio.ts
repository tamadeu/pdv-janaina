import { z } from "zod";
import { dia } from "./formato";

/**
 * Convenções:
 * - dinheiro em centavos inteiros;
 * - quantidade em milésimos inteiros (1,5 kg = 1500), para não somar erro de ponto flutuante;
 * - datas de registro em ISO UTC; vencimento em AAAA-MM-DD, no fuso do aparelho.
 */

const centavos = z.number().int().min(0).max(2_000_000_000);
const milesimos = z.number().int().min(-2_000_000_000).max(2_000_000_000);
const instante = z.iso.datetime();
const texto = z.string().max(2000).nullable();
const base = { id: z.uuid(), criadoEm: instante, atualizadoEm: instante };

export const FORMAS = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
  cheque: "Cheque",
} as const;
/** Chave de FORMAS ou, nas formas criadas pela usuária, o próprio nome. */
export type Forma = string;
export const FORMAS_PADRAO: Forma[] = Object.keys(FORMAS);
export const nomeForma = (f: Forma) => (Object.hasOwn(FORMAS, f) ? FORMAS[f as keyof typeof FORMAS] : f);
const forma = z.string().min(1).max(40);

export const UNIDADES = ["un", "cx", "sc", "kg", "g", "L", "ml", "m", "par", "dose"] as const;

const itensPedidos = z
  .array(z.object({ produtoId: z.uuid(), nome: z.string().min(1).max(200), unidade: z.string().min(1).max(20), quantidade: milesimos.min(1), precoCentavos: centavos }))
  .min(1)
  .max(200);

export const esquemas = {
  produtos: z.object({
    ...base,
    nome: z.string().min(1).max(200),
    codigo: texto,
    categoria: texto,
    unidade: z.string().min(1).max(20),
    precoCentavos: centavos,
    custoCentavos: centavos,
    estoqueMinimo: milesimos,
    // O padrão aceita quem ainda está com a versão do app anterior às fotos.
    imagemId: z.uuid().nullable().default(null),
    /** Aparece na página pública de pedidos, quando ela está ligada. */
    naLoja: z.boolean().default(true),
    ativo: z.boolean(),
  }),
  clientes: z.object({
    ...base,
    nome: z.string().min(1).max(200),
    propriedade: texto,
    telefone: texto,
    municipio: texto,
    referencia: texto,
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
    observacao: texto,
    ativo: z.boolean(),
  }),
  vendas: z.object({
    ...base,
    numero: z.number().int().min(1).max(2_000_000_000),
    clienteId: z.uuid().nullable(),
    subtotalCentavos: centavos,
    descontoCentavos: centavos,
    totalCentavos: centavos,
    vencimento: z.iso.date().nullable(),
    // Só quando o fiado foi dividido. Somam o que ficou devendo na hora da venda.
    parcelas: z.array(z.object({ vencimento: z.iso.date().nullable(), valorCentavos: centavos.min(1) })).max(60).nullable().default(null),
    observacao: texto,
    canceladaEm: instante.nullable(),
  }),
  itens: z.object({
    ...base,
    vendaId: z.uuid(),
    produtoId: z.uuid(),
    nome: z.string().min(1).max(200),
    unidade: z.string().min(1).max(20),
    quantidade: milesimos.min(1),
    precoCentavos: centavos,
    custoCentavos: centavos,
    totalCentavos: centavos,
  }),
  movimentos: z.object({
    ...base,
    produtoId: z.uuid(),
    vendaId: z.uuid().nullable(),
    tipo: z.enum(["entrada", "venda", "cancelamento", "ajuste"]),
    quantidade: milesimos,
    custoCentavos: centavos.nullable(),
    observacao: texto,
  }),
  pagamentos: z.object({
    ...base,
    clienteId: z.uuid().nullable(),
    vendaId: z.uuid().nullable(),
    forma,
    /** Data combinada para depositar o cheque. */
    bomPara: z.iso.date().nullable().default(null),
    depositadoEm: instante.nullable().default(null),
    valorCentavos: centavos.min(1),
    observacao: texto,
    canceladoEm: instante.nullable(),
  }),
  // Pedido para entregar depois. Só vira venda, e só mexe no estoque, na entrega.
  encomendas: z.object({
    ...base,
    clienteId: z.uuid(),
    dataEntrega: z.iso.date(),
    itens: itensPedidos,
    descontoCentavos: centavos,
    observacao: texto,
    entregueEm: instante.nullable(),
    vendaId: z.uuid().nullable(),
    canceladaEm: instante.nullable(),
  }),
  // Enviado pelo cliente na página pública. Quem cria é o servidor; o app só atende ou recusa.
  pedidos: z.object({
    ...base,
    nome: z.string().min(1).max(200),
    telefone: z.string().min(1).max(40),
    propriedade: texto,
    municipio: texto,
    desejadaPara: z.iso.date().nullable(),
    observacao: texto,
    itens: itensPedidos,
    atendidoEm: instante.nullable(),
    vendaId: z.uuid().nullable(),
    encomendaId: z.uuid().nullable(),
    recusadoEm: instante.nullable(),
  }),
  // Uma linha só, sempre com ID_CONFIGURACAO.
  configuracoes: z.object({
    ...base,
    nome: z.string().min(1).max(100),
    documento: texto,
    telefone: texto,
    chavePix: texto,
    titularPix: texto,
    tipoChavePix: z.enum(["celular", "cpf", "cnpj", "email", "aleatoria"]).nullable().default(null),
    mensagem: texto,
    logoId: z.uuid().nullable(),
    prazoFiadoDias: z.number().int().min(0).max(365),
    formas: z.array(forma).min(1).max(30),
    lojaAtiva: z.boolean().default(false),
  }),
};

export type Tabela = keyof typeof esquemas;
/** Pais antes dos filhos: é a ordem de gravação no Postgres, que tem chaves estrangeiras. */
export const TABELAS: Tabela[] = ["produtos", "clientes", "vendas", "itens", "movimentos", "pagamentos", "encomendas", "pedidos", "configuracoes"];

export type Linhas = { [T in Tabela]: z.infer<(typeof esquemas)[T]> };
export type Produto = Linhas["produtos"];
export type Cliente = Linhas["clientes"];
export type Venda = Linhas["vendas"];
export type Item = Linhas["itens"];
export type Movimento = Linhas["movimentos"];
export type Pagamento = Linhas["pagamentos"];
export type Encomenda = Linhas["encomendas"];
export type PedidoRecebido = Linhas["pedidos"];
export type ItemEncomenda = Encomenda["itens"][number];
export type Configuracao = Linhas["configuracoes"];

/** Fixo, para que dois aparelhos editem a mesma linha mesmo criando-a offline. */
export const ID_CONFIGURACAO = "c0f1a000-0000-4000-8000-000000000001";
export const CONFIGURACAO_PADRAO: Omit<Configuracao, "id" | "criadoEm" | "atualizadoEm"> = {
  nome: "Janaina", documento: null, telefone: null, chavePix: null, titularPix: null, tipoChavePix: null, mensagem: null,
  logoId: null, prazoFiadoDias: 30, formas: FORMAS_PADRAO, lojaAtiva: false,
};

const LIMITE = 500;
export const mudancasSchema = z.object({
  produtos: z.array(esquemas.produtos).max(LIMITE).optional(),
  clientes: z.array(esquemas.clientes).max(LIMITE).optional(),
  vendas: z.array(esquemas.vendas).max(LIMITE).optional(),
  itens: z.array(esquemas.itens).max(LIMITE).optional(),
  movimentos: z.array(esquemas.movimentos).max(LIMITE).optional(),
  pagamentos: z.array(esquemas.pagamentos).max(LIMITE).optional(),
  encomendas: z.array(esquemas.encomendas).max(LIMITE).optional(),
  pedidos: z.array(esquemas.pedidos).max(LIMITE).optional(),
  configuracoes: z.array(esquemas.configuracoes).max(LIMITE).optional(),
});
export type Mudancas = { [T in Tabela]?: Linhas[T][] };
export type RespostaSync = { cursor: number; mudancas: Mudancas; mais: boolean };

export const totalItem = (precoCentavos: number, quantidade: number) =>
  Math.round((precoCentavos * quantidade) / 1000);

export const aberta = (e: Encomenda) => !e.entregueEm && !e.canceladaEm;
export const pedidoNovo = (p: PedidoRecebido) => !p.atendidoEm && !p.recusadoEm;
export const totalEncomenda = (e: Pick<Encomenda, "itens" | "descontoCentavos">) =>
  Math.max(0, e.itens.reduce((s, i) => s + totalItem(i.precoCentavos, i.quantidade), 0) - e.descontoCentavos);

/** O que foi encomendado e não está na venda, ou está em quantidade menor. */
export function faltaEntregar(encomendados: ItemEncomenda[], vendidos: { produtoId: string; quantidade: number }[]) {
  const levou = new Map(vendidos.map((v) => [v.produtoId, v.quantidade]));
  return encomendados.map((i) => ({ ...i, quantidade: i.quantidade - (levou.get(i.produtoId) ?? 0) })).filter((i) => i.quantidade > 0);
}

/** Soma por produto das encomendas em aberto até a data, inclusive as atrasadas. Sem data, todas. */
export function listaDeCarga(encomendas: Encomenda[], ate?: string) {
  const carga = new Map<string, { produtoId: string; nome: string; unidade: string; quantidade: number }>();
  for (const e of encomendas) {
    if (!aberta(e) || (ate && e.dataEntrega > ate)) continue;
    for (const i of e.itens) {
      const c = carga.get(i.produtoId) ?? { produtoId: i.produtoId, nome: i.nome, unidade: i.unidade, quantidade: 0 };
      c.quantidade += i.quantidade;
      carga.set(i.produtoId, c);
    }
  }
  return [...carga.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function saldoPorProduto(movimentos: Pick<Movimento, "produtoId" | "quantidade">[]) {
  const saldo = new Map<string, number>();
  for (const m of movimentos) saldo.set(m.produtoId, (saldo.get(m.produtoId) ?? 0) + m.quantidade);
  return saldo;
}

export type Parcela = { vencimento: string | null; valorCentavos: number };
/** `numero` 0 é a dívida reaberta por cheque que voltou, fora da contagem de parcelas. */
export type ParcelaAberta = Parcela & { numero: number; total: number; aberto: number; vencida: boolean };
export const nomeParcela = (p: Pick<ParcelaAberta, "numero">) => (p.numero ? `${p.numero}ª parcela` : "cheque devolvido");
export type VendaAberta = { venda: Venda; aberto: number; vencida: boolean; parcelas: ParcelaAberta[] };
export type Conta = { saldo: number; vencido: number; abertas: VendaAberta[] };

/**
 * Conta de fiado de um cliente. Pagamento feito na venda abate aquela venda;
 * pagamento avulso abate primeiro o que vence antes. Saldo negativo é crédito do cliente.
 */
export function contaDoCliente(vendas: Venda[], pagamentos: Pagamento[], hoje: string): Conta {
  const pagoNaVenda = new Map<string, number>();
  const devolvidos = new Map<string, Parcela & { em: string }>();
  let avulso = 0;
  for (const p of pagamentos) {
    if (p.canceladoEm) {
      if (p.vendaId) devolvidos.set(p.vendaId, { vencimento: p.bomPara ?? null, valorCentavos: p.valorCentavos, em: dia(new Date(p.canceladoEm)) });
      continue;
    }
    if (p.vendaId) pagoNaVenda.set(p.vendaId, (pagoNaVenda.get(p.vendaId) ?? 0) + p.valorCentavos);
    else avulso += p.valorCentavos;
  }

  const devedoras: { venda: Venda; parcelas: ParcelaAberta[] }[] = [];
  for (const venda of vendas) {
    if (venda.canceladaEm) continue;
    const devido = venda.totalCentavos - (pagoNaVenda.get(venda.id) ?? 0);
    if (devido <= 0) continue;
    const devolvido = devolvidos.get(venda.id);
    const combinado = devido - (devolvido?.valorCentavos ?? 0);
    const base: Parcela[] = venda.parcelas?.length ? venda.parcelas : combinado > 0 ? [{ vencimento: venda.vencimento, valorCentavos: combinado }] : [];
    const total = base.length;
    const montar = (p: Parcela, numero: number): ParcelaAberta => ({ ...p, numero, total, aberto: p.valorCentavos, vencida: p.vencimento !== null && p.vencimento < hoje });
    devedoras.push({
      venda,
      parcelas: [...(devolvido ? [montar({ vencimento: devolvido.vencimento, valorCentavos: devolvido.valorCentavos }, 0)] : []), ...base.map((p, i) => montar(p, i + 1))],
    });
  }

  // A dívida do cheque devolvido entra na fila no dia em que ele voltou, depois das parcelas
  // daquele dia: assim o que o cliente já tinha quitado não reabre.
  const quando = (v: Venda, p: ParcelaAberta) => (p.numero ? p.vencimento : devolvidos.get(v.id)?.em) ?? dia(new Date(v.criadoEm));
  const fila = devedoras
    .flatMap(({ venda, parcelas }) => parcelas.map((parcela) => ({ parcela, ordem: `${quando(venda, parcela)} ${parcela.numero ? 0 : 1} ${venda.criadoEm}` })))
    .sort((a, b) => a.ordem.localeCompare(b.ordem) || a.parcela.numero - b.parcela.numero);
  for (const { parcela } of fila) {
    const abatido = Math.min(parcela.aberto, avulso);
    parcela.aberto -= abatido;
    avulso -= abatido;
  }

  let vencido = 0;
  let saldo = 0 - avulso;
  const abertas: VendaAberta[] = [];
  for (const { venda, parcelas } of devedoras) {
    const aberto = parcelas.reduce((s, p) => s + p.aberto, 0);
    if (aberto === 0) continue;
    const atrasado = parcelas.reduce((s, p) => s + (p.vencida ? p.aberto : 0), 0);
    saldo += aberto;
    vencido += atrasado;
    abertas.push({ venda, aberto, vencida: atrasado > 0, parcelas });
  }
  return { saldo, vencido, abertas: abertas.sort((a, b) => a.venda.criadoEm.localeCompare(b.venda.criadoEm)) };
}

/** Mesmo dia, `n` meses depois; dia 31 vira o último dia do mês mais curto. */
export function maisMeses(data: string, n: number) {
  const [a, m, d] = data.split("-").map(Number);
  const ultimo = new Date(a, m + n, 0).getDate();
  return dia(new Date(a, m - 1 + n, Math.min(d, ultimo)));
}

export type AjusteParcela = { vencimento?: string; valorCentavos?: number };
/**
 * Divide o fiado em parcelas mensais. Valor ajustado à mão fica fixo e o resto se divide entre as outras.
 * `diferenca` diferente de zero: as parcelas não fecham com o total.
 */
export function montarParcelas(total: number, n: number, primeira: string, ajustes: Record<number, AjusteParcela> = {}) {
  const indices = Array.from({ length: n }, (_, i) => i);
  const livres = indices.filter((i) => ajustes[i]?.valorCentavos === undefined);
  const resto = Math.max(0, total - indices.reduce((s, i) => s + (ajustes[i]?.valorCentavos ?? 0), 0));
  const cada = livres.length ? Math.floor(resto / livres.length) : 0;
  // Os centavos que sobram vão para a primeira parcela livre.
  const sobra = resto - cada * livres.length;
  const parcelas = indices.map((i) => ({
    vencimento: ajustes[i]?.vencimento || maisMeses(primeira, i),
    valorCentavos: ajustes[i]?.valorCentavos ?? cada + (i === livres[0] ? sobra : 0),
  }));
  return { parcelas, diferenca: total - parcelas.reduce((s, p) => s + p.valorCentavos, 0) };
}

export function contasPorCliente(vendas: Venda[], pagamentos: Pagamento[], hoje: string) {
  const grupos = new Map<string, { v: Venda[]; p: Pagamento[] }>();
  const grupo = (id: string) => {
    let g = grupos.get(id);
    if (!g) grupos.set(id, (g = { v: [], p: [] }));
    return g;
  };
  for (const v of vendas) if (v.clienteId) grupo(v.clienteId).v.push(v);
  for (const p of pagamentos) if (p.clienteId) grupo(p.clienteId).p.push(p);
  return new Map([...grupos].map(([id, g]) => [id, contaDoCliente(g.v, g.p, hoje)]));
}

/**
 * Divide o total entre o que foi recebido agora e o que fica no fiado.
 * Só dinheiro pode passar do total: a diferença é troco e não entra no caixa.
 */
export function fecharConta(total: number, recebido: Record<Forma, number>) {
  const valores = Object.entries(recebido).filter(([, v]) => v > 0);
  const soma = valores.reduce((s, [, v]) => s + v, 0);
  const excesso = Math.max(0, soma - total);
  const dinheiro = recebido.dinheiro ?? 0;
  if (excesso > dinheiro) return { ok: false as const, excesso };
  return {
    ok: true as const,
    fiado: Math.max(0, total - soma),
    troco: excesso,
    pagamentos: valores
      .map(([forma, v]) => ({ forma, valorCentavos: forma === "dinheiro" ? v - excesso : v }))
      .filter((p) => p.valorCentavos > 0),
  };
}

export function resumoDoPeriodo(
  dados: { vendas: Venda[]; itens: Item[]; pagamentos: Pagamento[] },
  de: string,
  ate: string,
) {
  const dentro = (iso: string) => iso >= de && iso < ate;
  const vendas = dados.vendas.filter((v) => !v.canceladaEm && dentro(v.criadoEm));
  const porId = new Map(vendas.map((v) => [v.id, v]));
  const vendido = vendas.reduce((s, v) => s + v.totalCentavos, 0);
  let custo = 0;
  const produtos = new Map<string, { nome: string; unidade: string; quantidade: number; total: number }>();
  for (const i of dados.itens) {
    const venda = porId.get(i.vendaId);
    if (!venda) continue;
    custo += totalItem(i.custoCentavos, i.quantidade);
    const p = produtos.get(i.produtoId) ?? { nome: i.nome, unidade: i.unidade, quantidade: 0, total: 0 };
    p.quantidade += i.quantidade;
    p.total += i.totalCentavos;
    produtos.set(i.produtoId, p);
  }
  const formas = new Map<Forma, number>();
  let recebido = 0;
  for (const p of dados.pagamentos) {
    if (p.canceladoEm || !dentro(p.criadoEm)) continue;
    recebido += p.valorCentavos;
    formas.set(p.forma, (formas.get(p.forma) ?? 0) + p.valorCentavos);
  }
  return {
    quantidade: vendas.length,
    vendido,
    recebido,
    lucro: vendido - custo,
    ticket: vendas.length ? Math.round(vendido / vendas.length) : 0,
    formas: [...formas].sort((a, b) => b[1] - a[1]),
    produtos: [...produtos.values()].sort((a, b) => b.total - a.total),
  };
}
