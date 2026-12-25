import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { contarPendentes, db, gravar, todas } from "@/lib/db-local";
import { lerConfiguracao } from "@/lib/configuracao";
import { esquemas, listaDeCarga, type PedidoRecebido } from "@/lib/dominio";
import { cancelarVenda, depositarCheque, mudarEncomenda, recusarPedido, registrarVenda, salvarEncomenda, salvarCliente, salvarConfiguracao, salvarProduto } from "@/lib/operacoes";
import { aplicarRecebidas, confirmarLote, montarLote } from "@/lib/sync";

const PRODUTO = { nome: "Sal mineral", codigo: null, categoria: null, unidade: "sc", precoCentavos: 12000, custoCentavos: 9000, estoqueMinimo: 0, imagemId: null, naLoja: true, ativo: true };
const CLIENTE = { nome: "João", propriedade: null, telefone: null, municipio: null, referencia: null, latitude: null, longitude: null, observacao: null, ativo: true };
const estoque = async (id: string) => (await db.movimentos.where("produtoId").equals(id).toArray()).reduce((s, m) => s + m.quantidade, 0);

beforeEach(async () => {
  for (const t of todas()) await t.clear();
});

const vender = (produtoId: string, clienteId: string | null, pix: number) =>
  registrarVenda({ itens: [{ produtoId, quantidade: 2000, precoCentavos: 12000 }], clienteId, descontoCentavos: 0, recebido: { pix }, chequePara: null, parcelas: null, vencimento: "2027-01-01", observacao: null });

it("venda baixa o estoque e cancelar devolve", async () => {
  const p = await salvarProduto(PRODUTO, undefined, 10000);
  const c = await salvarCliente(CLIENTE);
  const v = await vender(p.id, c.id, 10000);
  expect(v).toMatchObject({ numero: 1, totalCentavos: 24000, vencimento: "2027-01-01" });
  expect(await estoque(p.id)).toBe(8000);
  await cancelarVenda(v.id);
  await cancelarVenda(v.id);
  expect(await estoque(p.id)).toBe(10000);
  expect((await db.pagamentos.toArray()).every((x) => x.canceladoEm)).toBe(true);
});

it("fiado sem cliente não grava nada", async () => {
  const p = await salvarProduto(PRODUTO);
  await expect(vender(p.id, null, 0)).rejects.toThrow("Escolha o cliente");
  expect(await db.vendas.count()).toBe(0);
});

it("linha alterada durante o envio continua na fila", async () => {
  const p = await salvarProduto(PRODUTO);
  const lote = await montarLote();
  await salvarProduto({ ...PRODUTO, precoCentavos: 13000 }, p);
  await confirmarLote(lote);
  expect(await db.pendentes.count()).toBe(1);
  await confirmarLote(await montarLote());
  expect(await db.pendentes.count()).toBe(0);
});

it("versão antiga do servidor não apaga a edição local; a nova vence", async () => {
  const c = await salvarCliente(CLIENTE);
  const gravado = (await db.clientes.get(c.id))!;
  await gravar({ clientes: [{ ...gravado, nome: "Local" }] });
  await aplicarRecebidas({ clientes: [gravado] });
  expect((await db.clientes.get(c.id))!.nome).toBe("Local");
  await aplicarRecebidas({ clientes: [{ ...gravado, nome: "Servidor", atualizadoEm: "2099-01-01T00:00:00.000Z" }] });
  expect((await db.clientes.get(c.id))!.nome).toBe("Servidor");
  expect(await db.pendentes.count()).toBe(0);
});

it("trocar a foto cria outra imagem; editar sem trocar mantém a atual", async () => {
  await db.imagens.clear();
  const p = await salvarProduto(PRODUTO, undefined, 0, new ArrayBuffer(3));
  expect(await db.imagens.get(p.imagemId!)).toMatchObject({ enviada: 0 });
  const igual = await salvarProduto({ ...PRODUTO, nome: "Outro", imagemId: p.imagemId }, p);
  expect(igual.imagemId).toBe(p.imagemId);
  const trocada = await salvarProduto({ ...PRODUTO, imagemId: p.imagemId }, igual, 0, new ArrayBuffer(4));
  expect(trocada.imagemId).not.toBe(p.imagemId);
  expect(await contarPendentes()).toBe(3);
});

it("configuração é uma linha só e a edição parcial mantém o resto", async () => {
  await salvarConfiguracao({ nome: "Agro Janaina", chavePix: "67999123456" }, new ArrayBuffer(3));
  const antes = await lerConfiguracao();
  await salvarConfiguracao({ prazoFiadoDias: 60 });
  expect(await db.configuracoes.count()).toBe(1);
  expect(await lerConfiguracao()).toMatchObject({ nome: "Agro Janaina", chavePix: "67999123456", logoId: antes.logoId, prazoFiadoDias: 60 });
  expect(() => esquemas.configuracoes.parse(antes)).not.toThrow();
});

it("venda com cheque e fiado em parcelas", async () => {
  const p = await salvarProduto(PRODUTO);
  const c = await salvarCliente(CLIENTE);
  const base = { itens: [{ produtoId: p.id, quantidade: 1000, precoCentavos: 12000 }], descontoCentavos: 0, recebido: { cheque: 3000, Permuta: 1000 }, chequePara: "2027-02-10", vencimento: null, observacao: null };
  const parcelas = [{ vencimento: "2027-01-10", valorCentavos: 5000 }, { vencimento: "2027-02-10", valorCentavos: 3000 }];
  await expect(registrarVenda({ ...base, clienteId: c.id, parcelas: [parcelas[0], parcelas[0]] })).rejects.toThrow("não somam");
  const v = await registrarVenda({ ...base, clienteId: c.id, parcelas });
  expect(v).toMatchObject({ vencimento: "2027-01-10", parcelas });
  esquemas.vendas.parse(v);
  const pagos = await db.pagamentos.toArray();
  expect(pagos.map((x) => [x.forma, x.valorCentavos, x.bomPara]).sort()).toEqual([["Permuta", 1000, null], ["cheque", 3000, "2027-02-10"]]);
  await depositarCheque(pagos.find((x) => x.forma === "cheque")!.id);
  expect((await db.pagamentos.toArray()).filter((x) => x.depositadoEm)).toHaveLength(1);
});

it("cheque pré-datado exige cliente", async () => {
  const p = await salvarProduto(PRODUTO);
  const venda = { itens: [{ produtoId: p.id, quantidade: 1000, precoCentavos: 12000 }], clienteId: null, descontoCentavos: 0, recebido: { cheque: 12000 }, parcelas: null, vencimento: null, observacao: null };
  await expect(registrarVenda({ ...venda, chequePara: "2027-02-10" })).rejects.toThrow("cliente que deu o cheque");
});

it("encomenda não mexe no estoque; entrega parcial deixa o resto; entregar fecha e não repete", async () => {
  const p = await salvarProduto(PRODUTO, undefined, 10000);
  const q = await salvarProduto({ ...PRODUTO, nome: "Alface" }, undefined, 5000);
  const c = await salvarCliente(CLIENTE);
  const item = (produtoId: string, quantidade: number) => ({ produtoId, quantidade, precoCentavos: 12000 });
  const e = await salvarEncomenda({ itens: [item(p.id, 4000), item(q.id, 1000)], clienteId: c.id, descontoCentavos: 500, dataEntrega: "2027-01-10", observacao: null });
  esquemas.encomendas.parse(e);
  expect(await estoque(p.id)).toBe(10000);
  expect(listaDeCarga([e], "2027-01-09")).toEqual([]);
  expect(listaDeCarga([e, { ...e, dataEntrega: "2027-01-05" }], "2027-01-10").map((x) => [x.nome, x.quantidade])).toEqual([["Alface", 2000], ["Sal mineral", 8000]]);

  const entrega = (itens: ReturnType<typeof item>[], manterFalta = true) =>
    registrarVenda({ itens, clienteId: c.id, descontoCentavos: 0, recebido: { pix: itens.reduce((s, i) => s + (i.quantidade / 1000) * 12000, 0) }, chequePara: null, parcelas: null, vencimento: null, observacao: null, encomenda: { id: e.id, manterFalta } });
  await entrega([item(p.id, 3000)]);
  const resto = (await db.encomendas.get(e.id))!;
  expect(resto).toMatchObject({ entregueEm: null, descontoCentavos: 0 });
  expect(resto.itens.map((i) => [i.nome, i.quantidade])).toEqual([["Sal mineral", 1000], ["Alface", 1000]]);

  const v = await entrega([item(p.id, 1000)], false);
  expect(await db.encomendas.get(e.id)).toMatchObject({ vendaId: v.id, entregueEm: v.criadoEm });
  expect(await estoque(p.id)).toBe(6000);
  await expect(entrega([item(p.id, 1000)])).rejects.toThrow("já foi entregue");
  expect(await db.vendas.count()).toBe(2);
  await mudarEncomenda(e.id, { dataEntrega: "2027-05-05" });
  expect((await db.encomendas.get(e.id))!.dataEntrega).toBe("2027-01-10");
});

it("pedido da página é atendido pela venda ou pela encomenda, uma vez só", async () => {
  const p = await salvarProduto(PRODUTO);
  const c = await salvarCliente(CLIENTE);
  const pedido = (id: string): PedidoRecebido => ({
    id, criadoEm: "2027-01-01T00:00:00.000Z", atualizadoEm: "2027-01-01T00:00:00.000Z", nome: "Bia", telefone: "67999123456", propriedade: null, municipio: null, desejadaPara: null, observacao: null,
    itens: [{ produtoId: p.id, nome: p.nome, unidade: "sc", quantidade: 1000, precoCentavos: 12000 }], atendidoEm: null, vendaId: null, encomendaId: null, recusadoEm: null,
  });
  const [a, b, r] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await aplicarRecebidas({ pedidos: [pedido(a), pedido(b), pedido(r)] });
  const itens = [{ produtoId: p.id, quantidade: 1000, precoCentavos: 12000 }];
  const vender = () => registrarVenda({ itens, clienteId: c.id, descontoCentavos: 0, recebido: { pix: 12000 }, chequePara: null, parcelas: null, vencimento: null, observacao: null, pedidoId: a });
  const v = await vender();
  expect(await db.pedidos.get(a)).toMatchObject({ vendaId: v.id });
  await expect(vender()).rejects.toThrow("já foi atendido");
  const e = await salvarEncomenda({ itens, clienteId: c.id, descontoCentavos: 0, dataEntrega: "2027-01-10", observacao: null }, null, b);
  expect(await db.pedidos.get(b)).toMatchObject({ encomendaId: e.id });
  await recusarPedido(r);
  await recusarPedido(a);
  expect((await db.pedidos.get(r))!.recusadoEm).toBeTruthy();
  expect((await db.pedidos.get(a))!.recusadoEm).toBeNull();
  for (const x of await db.pedidos.toArray()) esquemas.pedidos.parse(x);
});
