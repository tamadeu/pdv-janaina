const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

export const reais = (centavos: number) => moeda.format(centavos / 100);
export const qtd = (milesimos: number, unidade?: string) =>
  numero.format(milesimos / 1000) + (unidade ? ` ${unidade}` : "");

/** "1.234,56" ou "1234.56" -> milésimos. Vazio ou inválido -> null. */
export function lerQuantidade(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? Math.round(n * 1000) : null;
}
export const textoQuantidade = (milesimos: number) => String(milesimos / 1000).replace(".", ",");

const doisDigitos = (n: number) => String(n).padStart(2, "0");
/** Dia no fuso do aparelho, AAAA-MM-DD. */
export const dia = (d: Date = new Date()) =>
  `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
export const diaMais = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return dia(d);
};
/** Exibe um AAAA-MM-DD sem passar por fuso. */
export const dataCurta = (aaaammdd: string) => aaaammdd.split("-").reverse().join("/");
export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Todas as palavras da busca precisam aparecer em algum dos campos. */
export function combina(busca: string, ...campos: (string | null)[]) {
  const alvo = normalizar(campos.filter(Boolean).join(" "));
  return normalizar(busca).split(/\s+/).every((p) => alvo.includes(p));
}

/** Telefone para wa.me: só dígitos, com 55 quando vier sem o código do país. */
export function whatsapp(telefone: string | null) {
  const d = (telefone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length < 10) return null;
  return d.length <= 11 ? `55${d}` : d;
}
