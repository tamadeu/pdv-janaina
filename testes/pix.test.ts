import { describe, expect, it } from "vitest";
import { codigoPix, deduzirTipo, normalizarChave } from "@/lib/pix";

describe("chave Pix", () => {
  it("normaliza como o banco registra", () => {
    expect(normalizarChave("celular", "(67) 99912-3456")).toBe("+5567999123456");
    expect(normalizarChave("celular", "+55 67 99912-3456")).toBe("+5567999123456");
    expect(normalizarChave("cpf", "529.982.247-25")).toBe("52998224725");
    expect(normalizarChave("cnpj", "11.222.333/0001-81")).toBe("11222333000181");
    expect(normalizarChave("cnpj", "12.abc.345/01de-35")).toBe("12ABC34501DE35");
    expect(normalizarChave("email", " Janaina@Exemplo.com ")).toBe("janaina@exemplo.com");
  });
  it("recusa chave com dígito errado", () => {
    expect(normalizarChave("cpf", "529.982.247-26")).toBeNull();
    expect(normalizarChave("cpf", "111.111.111-11")).toBeNull();
    expect(normalizarChave("cnpj", "11.222.333/0001-82")).toBeNull();
    expect(normalizarChave("aleatoria", "123")).toBeNull();
  });
  it("não adivinha quando CPF e celular servem", () => {
    expect(deduzirTipo("52998224725")).toBeNull();
    expect(deduzirTipo("67999123456")).toBe("celular");
    expect(deduzirTipo("a@b.com")).toBe("email");
  });
});

const dados = { nome: "Janaina", chavePix: "123e4567-e12b-12d1-a456-426655440000", tipoChavePix: null, titularPix: "Fulano de Tal" };

it("monta o código com tamanhos, valor e CRC certos", () => {
  expect(codigoPix({ ...dados, titularPix: "José Conceição de Albuquerque Neto" }, 12990, 7)).toBe(
    "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865406129.905802BR5925Jose Conceicao de Albuque6006BRASIL62110507PEDIDO7630404F8",
  );
});
it("sem valor, sem chave ou com chave ambígua não há código", () => {
  expect(codigoPix(dados, 0, 1)).toBeNull();
  expect(codigoPix({ ...dados, chavePix: null }, 100, 1)).toBeNull();
  expect(codigoPix({ ...dados, chavePix: "52998224725" }, 100, 1)).toBeNull();
});
