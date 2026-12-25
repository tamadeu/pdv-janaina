import { db, gravar, todas } from "./db-local";
import { aberta, CONFIGURACAO_PADRAO, faltaEntregar, fecharConta, pedidoNovo, ID_CONFIGURACAO, totalItem, type Cliente, type Configuracao, type Encomenda, type Forma, type Item, type Parcela, type Movimento, type Pagamento, type Produto, type Venda } from "./dominio";

const novo = () => {
  const agora = new Date().toISOString();
  return { id: crypto.randomUUID(), criadoEm: agora, atualizadoEm: agora };
};
type Dados<T> = Omit<T, "id" | "criadoEm" | "atualizadoEm">;

/** `foto` é um JPEG novo; sem ela, vale o `imagemId` que veio nos dados. */
export async function salvarProduto(dados: Dados<Produto>, atual?: Produto, estoqueInicial = 0, foto?: ArrayBuffer) {
  const imagemId = foto ? crypto.randomUUID() : dados.imagemId;
  const produto: Produto = { ...(atual ?? novo()), ...dados, imagemId };
  const movimentos: Movimento[] =
    !atual && estoqueInicial > 0
      ? [{ ...novo(), produtoId: produto.id, vendaId: null, tipo: "entrada", quantidade: estoqueInicial, custoCentavos: dados.custoCentavos, observacao: "Estoque inicial" }]
      : [];
  await db.transaction("rw", [...todas(), db.imagens], async () => {
    if (foto) await db.imagens.add({ id: imagemId!, bytes: foto, enviada: 0 });
    await gravar({ produtos: [produto], movimentos });
  });
  return produto;
}

export async function salvarCliente(dados: Dados<Cliente>, atual?: Cliente) {
  const cliente: Cliente = { ...(atual ?? novo()), ...dados };
  await gravar({ clientes: [cliente] });
  return cliente;
}

export async function salvarConfiguracao(dados: Partial<Dados<Configuracao>>, logo?: ArrayBuffer) {
  await db.transaction("rw", [...todas(), db.imagens], async () => {
    const atual = await db.configuracoes.get(ID_CONFIGURACAO);
    const configuracao: Configuracao = { ...novo(), ...CONFIGURACAO_PADRAO, ...atual, ...dados, id: ID_CONFIGURACAO };
    if (logo) {
      configuracao.logoId = crypto.randomUUID();
      await db.imagens.add({ id: configuracao.logoId, bytes: logo, enviada: 0 });
    }
    await gravar({ configuracoes: [configuracao] });
  });
}

/** Entrada soma ao estoque e, se veio custo, atualiza o custo do produto. */
export async function darEntrada(produto: Produto, quantidade: number, custoCentavos: number | null) {
  await gravar({
    produtos: custoCentavos !== null && custoCentavos !== produto.custoCentavos ? [{ ...produto, custoCentavos }] : [],
    movimentos: [{ ...novo(), produtoId: produto.id, vendaId: null, tipo: "entrada", quantidade, custoCentavos, observacao: null }],
  });
}

/** Contagem: registra a diferença entre o que o sistema achava e o que há na prateleira. */
export async function acertarContagem(produto: Produto, contado: number) {
  await db.transaction("rw", todas(), async () => {
    const movimentos = await db.movimentos.where("produtoId").equals(produto.id).toArray();
    const diferenca = contado - movimentos.reduce((s, m) => s + m.quantidade, 0);
    if (diferenca === 0) return;
    await gravar({
      movimentos: [{ ...novo(), produtoId: produto.id, vendaId: null, tipo: "ajuste", quantidade: diferenca, custoCentavos: null, observacao: "Contagem" }],
    });
  });
}

export type ItemCarrinho = { produtoId: string; quantidade: number; precoCentavos: number };

async function pedidoParaAtender(id: string | null | undefined) {
  if (!id) return null;
  const p = await db.pedidos.get(id);
  if (!p || !pedidoNovo(p)) throw new Error("Este pedido já foi atendido ou recusado. Descarte o pedido.");
  return p;
}

export async function registrarVenda(entrada: {
  itens: ItemCarrinho[];
  clienteId: string | null;
  descontoCentavos: number;
  recebido: Record<Forma, number>;
  /** Data do cheque, quando há um. */
  chequePara: string | null;
  vencimento: string | null;
  /** Só quando o fiado é dividido; substitui `vencimento`. */
  parcelas: Parcela[] | null;
  /** Encomenda que esta venda entrega. Com `manterFalta`, o que não foi levado continua encomendado. */
  encomenda?: { id: string; manterFalta: boolean } | null;
  /** Pedido da página pública que esta venda atende. */
  pedidoId?: string | null;
  observacao: string | null;
}): Promise<Venda> {
  if (!entrada.itens.length) throw new Error("Adicione pelo menos um produto.");
  return db.transaction("rw", todas(), async () => {
    const cabecalho = novo();
    const encomenda = entrada.encomenda ? await db.encomendas.get(entrada.encomenda.id) : undefined;
    if (entrada.encomenda && (!encomenda || !aberta(encomenda))) throw new Error("Esta encomenda já foi entregue ou cancelada. Descarte o pedido.");
    const pedido = await pedidoParaAtender(entrada.pedidoId);
    const produtos = await db.produtos.bulkGet(entrada.itens.map((i) => i.produtoId));
    const itens: Item[] = entrada.itens.map((i, n) => {
      const p = produtos[n];
      if (!p) throw new Error("Um produto do carrinho não existe mais. Remova e tente de novo.");
      return {
        ...novo(), vendaId: cabecalho.id, produtoId: p.id, nome: p.nome, unidade: p.unidade,
        quantidade: i.quantidade, precoCentavos: i.precoCentavos, custoCentavos: p.custoCentavos,
        totalCentavos: totalItem(i.precoCentavos, i.quantidade),
      };
    });
    const subtotalCentavos = itens.reduce((s, i) => s + i.totalCentavos, 0);
    if (entrada.descontoCentavos > subtotalCentavos) throw new Error("O desconto é maior que a venda.");
    const totalCentavos = subtotalCentavos - entrada.descontoCentavos;
    const conta = fecharConta(totalCentavos, entrada.recebido);
    if (!conta.ok) throw new Error("O valor recebido passa do total. Só dinheiro pode ter troco.");
    if (conta.fiado > 0 && !entrada.clienteId) throw new Error("Escolha o cliente para deixar no fiado.");
    const temCheque = conta.pagamentos.some((p) => p.forma === "cheque");
    if (temCheque && entrada.chequePara && !entrada.clienteId) throw new Error("Escolha o cliente que deu o cheque.");
    const parcelas = conta.fiado > 0 && entrada.parcelas && entrada.parcelas.length > 1 ? entrada.parcelas : null;
    if (parcelas && (parcelas.some((p) => p.valorCentavos <= 0) || parcelas.reduce((s, p) => s + p.valorCentavos, 0) !== conta.fiado))
      throw new Error("As parcelas não somam o valor do fiado.");

    const ultima = await db.vendas.orderBy("numero").last();
    const venda: Venda = {
      ...cabecalho, numero: (ultima?.numero ?? 0) + 1, clienteId: entrada.clienteId,
      subtotalCentavos, descontoCentavos: entrada.descontoCentavos, totalCentavos,
      vencimento: parcelas ? parcelas[0].vencimento : conta.fiado > 0 ? entrada.vencimento : null, parcelas, observacao: entrada.observacao, canceladaEm: null,
    };
    const falta = encomenda && entrada.encomenda?.manterFalta ? faltaEntregar(encomenda.itens, entrada.itens) : [];
    await gravar({
      // O desconto combinado foi usado nesta entrega.
      encomendas: !encomenda ? [] : [falta.length ? { ...encomenda, itens: falta, descontoCentavos: 0 } : { ...encomenda, entregueEm: cabecalho.criadoEm, vendaId: venda.id }],
      pedidos: pedido ? [{ ...pedido, atendidoEm: cabecalho.criadoEm, vendaId: venda.id }] : [],
      vendas: [venda],
      itens,
      movimentos: itens.map((i) => ({
        ...novo(), produtoId: i.produtoId, vendaId: venda.id, tipo: "venda" as const,
        quantidade: -i.quantidade, custoCentavos: null, observacao: null,
      })),
      pagamentos: conta.pagamentos.map((p) => ({
        ...novo(), clienteId: entrada.clienteId, vendaId: venda.id, forma: p.forma,
        valorCentavos: p.valorCentavos, observacao: null, canceladoEm: null,
        bomPara: p.forma === "cheque" ? entrada.chequePara : null, depositadoEm: null,
      })),
    });
    return venda;
  });
}

/** Devolve os itens ao estoque e anula o que foi recebido na própria venda. */
export async function cancelarVenda(id: string) {
  await db.transaction("rw", todas(), async () => {
    const venda = await db.vendas.get(id);
    if (!venda || venda.canceladaEm) return;
    const agora = new Date().toISOString();
    const itens = await db.itens.where("vendaId").equals(id).toArray();
    const pagamentos = await db.pagamentos.where("vendaId").equals(id).toArray();
    await gravar({
      vendas: [{ ...venda, canceladaEm: agora }],
      movimentos: itens.map((i) => ({
        ...novo(), produtoId: i.produtoId, vendaId: id, tipo: "cancelamento" as const,
        quantidade: i.quantidade, custoCentavos: null, observacao: null,
      })),
      pagamentos: pagamentos.map((p) => ({ ...p, canceladoEm: agora })),
    });
  });
}

export async function receberFiado(clienteId: string, forma: Forma, valorCentavos: number, chequePara: string | null = null) {
  const pagamento: Pagamento = { ...novo(), clienteId, vendaId: null, forma, valorCentavos, observacao: null, canceladoEm: null, bomPara: forma === "cheque" ? chequePara : null, depositadoEm: null };
  await gravar({ pagamentos: [pagamento] });
}

export async function anularRecebimento(id: string) {
  const p = await db.pagamentos.get(id);
  if (p && !p.canceladoEm) await gravar({ pagamentos: [{ ...p, canceladoEm: new Date().toISOString() }] });
}

export async function depositarCheque(id: string) {
  const p = await db.pagamentos.get(id);
  if (p && !p.canceladoEm) await gravar({ pagamentos: [{ ...p, depositadoEm: new Date().toISOString() }] });
}
export async function desfazerDeposito(id: string) {
  const p = await db.pagamentos.get(id);
  if (p) await gravar({ pagamentos: [{ ...p, depositadoEm: null }] });
}

type DadosEncomenda = { itens: ItemCarrinho[]; clienteId: string; descontoCentavos: number; dataEntrega: string; observacao: string | null };
/** Com `id`, muda a encomenda que já existe. */
export async function salvarEncomenda(dados: DadosEncomenda, id?: string | null, pedidoId?: string | null): Promise<Encomenda> {
  if (!dados.itens.length) throw new Error("Adicione pelo menos um produto.");
  return db.transaction("rw", todas(), async () => {
    const atual = id ? await db.encomendas.get(id) : undefined;
    if (id && (!atual || !aberta(atual))) throw new Error("Esta encomenda já foi entregue ou cancelada. Descarte o pedido.");
    const produtos = await db.produtos.bulkGet(dados.itens.map((i) => i.produtoId));
    const itens = dados.itens.map((i, n) => {
      const p = produtos[n];
      if (!p) throw new Error("Um produto do carrinho não existe mais. Remova e tente de novo.");
      return { produtoId: p.id, nome: p.nome, unidade: p.unidade, quantidade: i.quantidade, precoCentavos: i.precoCentavos };
    });
    if (dados.descontoCentavos > itens.reduce((s, i) => s + totalItem(i.precoCentavos, i.quantidade), 0)) throw new Error("O desconto é maior que o pedido.");
    const encomenda: Encomenda = { ...(atual ?? { ...novo(), entregueEm: null, vendaId: null, canceladaEm: null }), ...dados, itens };
    const pedido = await pedidoParaAtender(pedidoId);
    await gravar({ encomendas: [encomenda], pedidos: pedido ? [{ ...pedido, atendidoEm: new Date().toISOString(), encomendaId: encomenda.id }] : [] });
    return encomenda;
  });
}

export async function mudarEncomenda(id: string, mudanca: Partial<Pick<Encomenda, "dataEntrega" | "canceladaEm">>) {
  const e = await db.encomendas.get(id);
  if (e && aberta(e)) await gravar({ encomendas: [{ ...e, ...mudanca }] });
}

export async function recusarPedido(id: string) {
  const p = await db.pedidos.get(id);
  if (p && pedidoNovo(p)) await gravar({ pedidos: [{ ...p, recusadoEm: new Date().toISOString() }] });
}
