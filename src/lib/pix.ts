import qrcode from "qrcode-generator";
import type { Configuracao } from "./dominio";

export const TIPOS_CHAVE = { celular: "Celular", cpf: "CPF", cnpj: "CNPJ", email: "E-mail", aleatoria: "Chave aleatória" } as const;
export type TipoChave = keyof typeof TIPOS_CHAVE;

/** Dígitos verificadores por módulo 11. Letras contam como no CNPJ alfanumérico: código do caractere menos 48. */
function verificadoresConferem(s: string, pesos: number[][]) {
  return pesos.every((p) => {
    const resto = p.reduce((soma, peso, i) => soma + (s.charCodeAt(i) - 48) * peso, 0) % 11;
    return Number(s[p.length]) === (resto < 2 ? 0 : 11 - resto);
  });
}
const CPF = [[10, 9, 8, 7, 6, 5, 4, 3, 2], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]];
const CNPJ = [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]];

/** A chave no formato em que o banco a registra, ou null se não for válida para o tipo. */
export function normalizarChave(tipo: TipoChave, chave: string): string | null {
  const s = chave.trim();
  const digitos = s.replace(/\D/g, "");
  switch (tipo) {
    case "celular": {
      const nacional = digitos.length > 11 && digitos.startsWith("55") ? digitos.slice(2) : digitos;
      return /^[1-9]{2}\d{8,9}$/.test(nacional) ? `+55${nacional}` : null;
    }
    case "cpf":
      return digitos.length === 11 && !/^(\d)\1+$/.test(digitos) && verificadoresConferem(digitos, CPF) ? digitos : null;
    case "cnpj": {
      const c = s.replace(/[^\da-z]/gi, "").toUpperCase();
      return /^[\dA-Z]{12}\d{2}$/.test(c) && !/^(.)\1+$/.test(c) && verificadoresConferem(c, CNPJ) ? c : null;
    }
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 77 ? s.toLowerCase() : null;
    case "aleatoria":
      return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(s) ? s.toLowerCase() : null;
  }
}

/** Só responde quando um único tipo serve: 11 dígitos podem ser CPF e celular ao mesmo tempo. */
export function deduzirTipo(chave: string): TipoChave | null {
  const possiveis = (Object.keys(TIPOS_CHAVE) as TipoChave[]).filter((t) => normalizarChave(t, chave));
  return possiveis.length === 1 ? possiveis[0] : null;
}

const campo = (id: string, valor: string) => id + String(valor.length).padStart(2, "0") + valor;
const semAcento = (s: string, limite: number) =>
  s.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim().slice(0, limite).trim();

/** CRC-16/CCITT-FALSE, exigido no fim do código. */
function crc16(s: string) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export type DadosPix = Pick<Configuracao, "nome" | "chavePix" | "tipoChavePix" | "titularPix">;

/**
 * Pix copia e cola estático (padrão BR Code do Banco Central), com valor fechado.
 * É montado no aparelho, sem banco: o app não fica sabendo quando o cliente paga.
 */
export function codigoPix(dados: DadosPix, valorCentavos: number, numeroPedido: number): string | null {
  if (!dados.chavePix || valorCentavos <= 0) return null;
  const tipo = dados.tipoChavePix ?? deduzirTipo(dados.chavePix);
  const chave = tipo && normalizarChave(tipo, dados.chavePix);
  if (!chave) return null;
  const semCrc = [
    campo("00", "01"),
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave)),
    campo("52", "0000"),
    campo("53", "986"),
    campo("54", (valorCentavos / 100).toFixed(2)),
    campo("58", "BR"),
    campo("59", semAcento(dados.titularPix || dados.nome, 25) || "RECEBEDOR"),
    // Cidade é obrigatória no padrão; o banco mostra a que consta no cadastro da chave.
    campo("60", "BRASIL"),
    campo("62", campo("05", `PEDIDO${numeroPedido}`)),
    "6304",
  ].join("");
  return semCrc + crc16(semCrc);
}

/** Matriz do QR Code: `escuro(linha, coluna)`. */
export function matrizQr(texto: string) {
  const qr = qrcode(0, "M");
  qr.addData(texto, "Byte");
  qr.make();
  return { lado: qr.getModuleCount(), escuro: (l: number, c: number) => qr.isDark(l, c) };
}
