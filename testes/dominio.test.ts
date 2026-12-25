import { describe, expect, it } from "vitest";
import { contaDoCliente, fecharConta, totalItem, type Pagamento, type Venda } from "@/lib/dominio";
import { combina, lerQuantidade, whatsapp } from "@/lib/formato";

const venda = (id: string, criadoEm: string, totalCentavos: number, extra: Partial<Venda> = {}) =>
  ({ id, criadoEm, totalCentavos, vencimento: null, canceladaEm: null, ...extra }) as Venda;
const pago = (valorCentavos: number, extra: Partial<Pagamento> = {}) =>
  ({ valorCentavos, vendaId: null, canceladoEm: null, ...extra }) as Pagamento;

describe("conta do cliente", () => {
  const vendas = [
    venda("b", "2026-02-01T00:00:00.000Z", 5000, { vencimento: "2026-03-01" }),
    venda("a", "2026-01-01T00:00:00.000Z", 10000, { vencimento: "2026-02-01" }),
  ];
  it("abate a venda mais antiga primeiro", () => {
    const c = contaDoCliente(vendas, [pago(12000)], "2026-02-15");
    expect(c.saldo).toBe(3000);
    expect(c.abertas.map((a) => [a.venda.id, a.aberto])).toEqual([["b", 3000]]);
    expect(c.vencido).toBe(0);
  });
  it("pagamento feito na venda abate só aquela venda", () => {
    const c = contaDoCliente(vendas, [pago(5000, { vendaId: "b" })], "2026-02-15");
    expect(c.abertas.map((a) => a.venda.id)).toEqual(["a"]);
    expect(c.vencido).toBe(10000);
  });
  it("no dia do vencimento ainda não venceu", () => {
    expect(contaDoCliente(vendas, [], "2026-02-01").vencido).toBe(0);
  });
  it("ignora venda cancelada e pagamento anulado; sobra vira crédito", () => {
    const c = contaDoCliente([venda("x", "2026-01-01T00:00:00.000Z", 9000, { canceladaEm: "x" })], [pago(1000, { canceladoEm: "x" }), pago(700)], "2026-02-01");
    expect(c.saldo).toBe(-700);
  });
});

describe("fechar conta", () => {
  it("troco sai do dinheiro e não entra no caixa", () => {
    expect(fecharConta(8000, { pix: 5000, dinheiro: 5000 })).toEqual({
      ok: true, fiado: 0, troco: 2000,
      pagamentos: [{ forma: "pix", valorCentavos: 5000 }, { forma: "dinheiro", valorCentavos: 3000 }],
    });
  });
  it("pix acima do total é erro", () => expect(fecharConta(8000, { pix: 9000 }).ok).toBe(false));
  it("o que falta vira fiado", () => expect(fecharConta(8000, { pix: 3000 })).toMatchObject({ fiado: 5000, troco: 0 }));
});

it("quantidade quebrada arredonda ao centavo", () => expect(totalItem(1999, 1500)).toBe(2999));

it("lê quantidade como se escreve aqui", () => {
  expect(lerQuantidade("2,5")).toBe(2500);
  expect(lerQuantidade("1.250,5")).toBe(1250500);
  expect(lerQuantidade("abc")).toBeNull();
  expect(lerQuantidade("")).toBeNull();
});

it("busca ignora acento e ordem", () => expect(combina("sal racao", "Ração com Sal", null)).toBe(true));

it("telefone para o WhatsApp", () => {
  expect(whatsapp("(67) 99912-3456")).toBe("5567999123456");
  expect(whatsapp("+55 67 99912-3456")).toBe("5567999123456");
  expect(whatsapp("9912")).toBeNull();
});
