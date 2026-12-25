import { z } from "zod";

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
export type Forma = keyof typeof FORMAS;

const FORMAS_LISTA = Object.keys(FORMAS) as [Forma, ...Forma[]];

export const UNIDADES = ["un", "cx", "sc", "kg", "g", "L", "ml", "m", "par", "dose"] as const;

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
    forma: z.enum(FORMAS_LISTA),
    valorCentavos: centavos.min(1),
    observacao: texto,
    canceladoEm: instante.nullable(),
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
    formas: z.array(z.enum(FORMAS_LISTA)).min(1).max(FORMAS_LISTA.length),
  }),
};

export type Tabela = keyof typeof esquemas;
/** Pais antes dos filhos: é a ordem de gravação no Postgres, que tem chaves estrangeiras. */
export const TABELAS: Tabela[] = ["produtos", "clientes", "vendas", "itens", "movimentos", "pagamentos", "configuracoes"];

export type Linhas = { [T in Tabela]: z.infer<(typeof esquemas)[T]> };
export type Produto = Linhas["produtos"];
export type Cliente = Linhas["clientes"];
export type Venda = Linhas["vendas"];
export type Item = Linhas["itens"];
export type Movimento = Linhas["movimentos"];
export type Pagamento = Linhas["pagamentos"];
export type Configuracao = Linhas["configuracoes"];

/** Fixo, para que dois aparelhos editem a mesma linha mesmo criando-a offline. */
export const ID_CONFIGURACAO = "c0f1a000-0000-4000-8000-000000000001";
export const CONFIGURACAO_PADRAO: Omit<Configuracao, "id" | "criadoEm" | "atualizadoEm"> = {
  nome: "Janaina", documento: null, telefone: null, chavePix: null, titularPix: null, tipoChavePix: null, mensagem: null,
  logoId: null, prazoFiadoDias: 30, formas: FORMAS_LISTA,
};

const LIMITE = 500;
export const mudancasSchema = z.object({
  produtos: z.array(esquemas.produtos).max(LIMITE).optional(),
  clientes: z.array(esquemas.clientes).max(LIMITE).optional(),
  vendas: z.array(esquemas.vendas).max(LIMITE).optional(),
  itens: z.array(esquemas.itens).max(LIMITE).optional(),
  movimentos: z.array(esquemas.movimentos).max(LIMITE).optional(),
  pagamentos: z.array(esquemas.pagamentos).max(LIMITE).optional(),
  configuracoes: z.array(esquemas.configuracoes).max(LIMITE).optional(),
});
export type Mudancas = { [T in Tabela]?: Linhas[T][] };
export type RespostaSync = { cursor: number; mudancas: Mudancas; mais: boolean };

export const totalItem = (precoCentavos: number, quantidade: number) =>
  Math.round((precoCentavos * quantidade) / 1000);

export function saldoPorProduto(movimentos: Pick<Movimento, "produtoId" | "quantidade">[]) {
  const saldo = new Map<string, number>();
  for (const m of movimentos) saldo.set(m.produtoId, (saldo.get(m.produtoId) ?? 0) + m.quantidade);
  return saldo;
}

export type VendaAberta = { venda: Venda; aberto: number; vencida: boolean };
export type Conta = { saldo: number; vencido: number; abertas: VendaAberta[] };

/**
 * Conta de fiado de um cliente. Pagamento feito na venda abate aquela venda;
 * pagamento avulso abate as vendas mais antigas primeiro. Saldo negativo é crédito do cliente.
 */
export function contaDoCliente(vendas: Venda[], pagamentos: Pagamento[], hoje: string): Conta {
  const pagoNaVenda = new Map<string, number>();
  let avulso = 0;
  for (const p of pagamentos) {
    if (p.canceladoEm) continue;
    if (p.vendaId) pagoNaVenda.set(p.vendaId, (pagoNaVenda.get(p.vendaId) ?? 0) + p.valorCentavos);
    else avulso += p.valorCentavos;
  }
  const abertas: VendaAberta[] = [];
  let vencido = 0;
  let saldo = 0;
  const validas = vendas.filter((v) => !v.canceladaEm).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  for (const venda of validas) {
    const devido = venda.totalCentavos - (pagoNaVenda.get(venda.id) ?? 0);
    if (devido <= 0) continue;
    const abatido = Math.min(devido, avulso);
    avulso -= abatido;
    const aberto = devido - abatido;
    if (aberto === 0) continue;
    const vencida = venda.vencimento !== null && venda.vencimento < hoje;
    abertas.push({ venda, aberto, vencida });
    saldo += aberto;
    if (vencida) vencido += aberto;
  }
  return { saldo: saldo - avulso, vencido, abertas };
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
export function fecharConta(total: number, recebido: Partial<Record<Forma, number>>) {
  const valores = (Object.entries(recebido) as [Forma, number][]).filter(([, v]) => v > 0);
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
