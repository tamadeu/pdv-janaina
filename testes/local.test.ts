import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { contarPendentes, db, gravar, todas } from "@/lib/db-local";
import { lerConfiguracao } from "@/lib/configuracao";
import { esquemas } from "@/lib/dominio";
import { cancelarVenda, registrarVenda, salvarCliente, salvarConfiguracao, salvarProduto } from "@/lib/operacoes";
import { aplicarRecebidas, confirmarLote, montarLote } from "@/lib/sync";

const PRODUTO = { nome: "Sal mineral", codigo: null, categoria: null, unidade: "sc", precoCentavos: 12000, custoCentavos: 9000, estoqueMinimo: 0, imagemId: null, ativo: true };
const CLIENTE = { nome: "João", propriedade: null, telefone: null, municipio: null, referencia: null, latitude: null, longitude: null, observacao: null, ativo: true };
const estoque = async (id: string) => (await db.movimentos.where("produtoId").equals(id).toArray()).reduce((s, m) => s + m.quantidade, 0);

beforeEach(async () => {
  for (const t of todas()) await t.clear();
});

const vender = (produtoId: string, clienteId: string | null, pix: number) =>
  registrarVenda({ itens: [{ produtoId, quantidade: 2000, precoCentavos: 12000 }], clienteId, descontoCentavos: 0, recebido: { pix }, vencimento: "2027-01-01", observacao: null });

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
