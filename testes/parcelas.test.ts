import { expect, it } from "vitest";
import { listarCompromissos, resumoDoDia } from "@/lib/compromissos";
import { contaDoCliente, maisMeses, montarParcelas, type Pagamento, type Venda } from "@/lib/dominio";

const venda = (id: string, criadoEm: string, totalCentavos: number, extra: Partial<Venda> = {}) =>
  ({ id, criadoEm: `${criadoEm}T15:00:00.000Z`, numero: 1, clienteId: "c", totalCentavos, vencimento: null, parcelas: null, canceladaEm: null, ...extra }) as Venda;
const pago = (valorCentavos: number, extra: Partial<Pagamento> = {}) =>
  ({ id: "p", clienteId: "c", forma: "pix", valorCentavos, vendaId: null, canceladoEm: null, bomPara: null, depositadoEm: null, ...extra }) as Pagamento;
const p = (vencimento: string, valorCentavos: number) => ({ vencimento, valorCentavos });

it("divide sem perder centavo e respeita o fim do mês", () => {
  const { parcelas, diferenca } = montarParcelas(10000, 3, "2027-01-31");
  expect(parcelas).toEqual([p("2027-01-31", 3334), p("2027-02-28", 3333), p("2027-03-31", 3333)]);
  expect(diferenca).toBe(0);
  expect(maisMeses("2027-12-15", 2)).toBe("2028-02-15");
});

it("valor fixado à mão redistribui o resto; se não fechar, aponta a diferença", () => {
  expect(montarParcelas(10000, 3, "2027-01-10", { 0: { valorCentavos: 5000 } }).parcelas.map((x) => x.valorCentavos)).toEqual([5000, 2500, 2500]);
  expect(montarParcelas(10000, 2, "2027-01-10", { 0: { valorCentavos: 5000 }, 1: { valorCentavos: 4000 } }).diferenca).toBe(1000);
  expect(montarParcelas(10000, 2, "2027-01-10", { 0: { valorCentavos: 12000 } }).diferenca).toBe(-2000);
});

const parcelada = venda("a", "2027-01-01", 9000, { parcelas: [p("2027-02-01", 3000), p("2027-03-01", 3000), p("2027-04-01", 3000)] });

it("recebimento abate o que vence antes, mesmo de outra venda", () => {
  const outra = venda("b", "2027-01-05", 1000, { vencimento: "2027-02-15" });
  const c = contaDoCliente([parcelada, outra], [pago(4500)], "2027-03-10");
  expect(c.abertas.map((a) => [a.venda.id, a.parcelas.map((x) => x.aberto)])).toEqual([["a", [0, 2500, 3000]]]);
  expect([c.saldo, c.vencido]).toEqual([5500, 2500]);
});

it("cheque da venda que volta reabre a dívida", () => {
  const v = { ...parcelada, totalCentavos: 10000 };
  const cheque = pago(1000, { vendaId: "a", forma: "cheque", bomPara: "2027-01-01" });
  expect(contaDoCliente([v], [cheque], "2027-01-02").saldo).toBe(9000);
  expect(contaDoCliente([v], [{ ...cheque, canceladoEm: "2027-02-01T15:00:00.000Z" }], "2027-01-02")).toMatchObject({ saldo: 10000, vencido: 1000 });
  const voltou = [{ ...cheque, canceladoEm: "2027-02-01T15:00:00.000Z" }];
  expect(contaDoCliente([v], voltou, "2027-01-02").abertas[0].parcelas.map((x) => [x.numero, x.total, x.aberto])).toEqual([[0, 3, 1000], [1, 3, 3000], [2, 3, 3000], [3, 3, 3000]]);
  expect(listarCompromissos({ vendas: [v], pagamentos: voltou, clientes: [] }, "2027-01-02")[0]).toMatchObject({ data: "2027-01-01", valor: 1000, detalhe: "cheque devolvido do pedido nº 1" });
  // A 1ª parcela, já paga, continua paga; o que vier depois quita o cheque antes da 2ª.
  const depois = (valor: number) => contaDoCliente([v], [...voltou, pago(valor)], "2027-02-02").abertas[0].parcelas.map((x) => x.aberto);
  expect(depois(3000)).toEqual([1000, 0, 3000, 3000]);
  expect(depois(4000)).toEqual([0, 0, 3000, 3000]);
  // Venda paga inteira no cheque, e venda com cheque e fiado sem parcelas.
  const simples = (total: number, vencimento: string | null) => contaDoCliente([venda("a", "2027-01-01", total, { vencimento })], voltou, "2027-01-02").abertas[0].parcelas.map((x) => [x.numero, x.vencimento, x.aberto]);
  expect(simples(1000, null)).toEqual([[0, "2027-01-01", 1000]]);
  expect(simples(3000, "2027-02-01")).toEqual([[0, "2027-01-01", 1000], [1, "2027-02-01", 2000]]);
});

it("agenda e notificação", () => {
  const dados = { vendas: [parcelada], pagamentos: [pago(3000), pago(700, { id: "q", vendaId: "z", forma: "cheque", bomPara: "2027-03-02" })], clientes: [{ id: "c", nome: "Antônio" }] };
  const lista = (hoje: string) => listarCompromissos(dados, hoje);
  expect(lista("2027-03-01").map((c) => [c.tipo, c.data, c.valor])).toEqual([["parcela", "2027-03-01", 3000], ["cheque", "2027-03-02", 700], ["parcela", "2027-04-01", 3000]]);
  const r = resumoDoDia(lista("2027-03-01"), [], "2027-03-01")!;
  expect(r.titulo).toBe("2 vencimentos entre hoje e amanhã");
  expect(r.corpo.replace(/\u00a0/g, " ")).toBe("Antônio: R$ 30,00, vence hoje\nAntônio: R$ 7,00, depositar cheque amanhã");
  // 9/3/2027 é terça e 15/3 é segunda: atraso só é lembrado na segunda.
  expect(resumoDoDia(lista("2027-03-09"), [], "2027-03-09")).toBeNull();
  expect(resumoDoDia(lista("2027-03-15"), [], "2027-03-15")?.titulo).toBe("Pendências em atraso");
  const junto = resumoDoDia(lista("2027-03-01"), [{ nome: "Bia", data: "2027-03-02" }, { nome: "Leo", data: "2027-02-20" }], "2027-03-01")!;
  expect(junto.titulo).toBe("1 entrega e 2 vencimentos entre hoje e amanhã");
  expect(junto.corpo.split("\n")[0]).toBe("Bia: entregar amanhã");
  expect(junto.corpo).toContain("1 entrega atrasada");
  expect(resumoDoDia([], [{ nome: "Bia", data: "2027-03-02" }], "2027-03-01")?.tela).toBe("encomendas");
});
