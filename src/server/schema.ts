import { bigint, boolean, customType, date, doublePrecision, index, integer, jsonb, pgSequence, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** Numera cada gravação. O aparelho guarda o último número que viu e pede só o que veio depois. */
export const syncSeq = pgSequence("sync_seq");

const instante = (nome: string) => timestamp(nome, { withTimezone: true, precision: 3 });
const base = () => ({
  id: uuid("id").primaryKey(),
  criadoEm: instante("criado_em").notNull(),
  atualizadoEm: instante("atualizado_em").notNull(),
  seq: bigint("seq", { mode: "number" }).notNull().default(sql`nextval('sync_seq')`),
});

export const produtos = pgTable("produtos", {
  ...base(),
  nome: text("nome").notNull(),
  codigo: text("codigo"),
  categoria: text("categoria"),
  unidade: text("unidade").notNull(),
  precoCentavos: integer("preco_centavos").notNull(),
  custoCentavos: integer("custo_centavos").notNull(),
  estoqueMinimo: integer("estoque_minimo").notNull(),
  // Sem chave estrangeira: o produto sobe antes da foto, que pode demorar com sinal ruim.
  imagemId: uuid("imagem_id"),
  naLoja: boolean("na_loja").notNull().default(true),
  ativo: boolean("ativo").notNull(),
}, (t) => [index("produtos_seq").on(t.seq)]);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Fotos em JPEG já reduzidas pelo aparelho. Nunca mudam: trocar a foto cria outra linha. */
export const imagens = pgTable("imagens", {
  id: uuid("id").primaryKey(),
  criadoEm: instante("criado_em").notNull().defaultNow(),
  bytes: bytea("bytes").notNull(),
});

export const clientes = pgTable("clientes", {
  ...base(),
  nome: text("nome").notNull(),
  propriedade: text("propriedade"),
  telefone: text("telefone"),
  municipio: text("municipio"),
  referencia: text("referencia"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  observacao: text("observacao"),
  ativo: boolean("ativo").notNull(),
}, (t) => [index("clientes_seq").on(t.seq)]);

export const vendas = pgTable("vendas", {
  ...base(),
  numero: integer("numero").notNull(),
  clienteId: uuid("cliente_id").references(() => clientes.id),
  subtotalCentavos: integer("subtotal_centavos").notNull(),
  descontoCentavos: integer("desconto_centavos").notNull(),
  totalCentavos: integer("total_centavos").notNull(),
  vencimento: date("vencimento", { mode: "string" }),
  parcelas: jsonb("parcelas").$type<{ vencimento: string | null; valorCentavos: number }[]>(),
  observacao: text("observacao"),
  canceladaEm: instante("cancelada_em"),
}, (t) => [index("vendas_seq").on(t.seq), index("vendas_cliente").on(t.clienteId), index("vendas_criado").on(t.criadoEm)]);

export const itens = pgTable("itens", {
  ...base(),
  vendaId: uuid("venda_id").notNull().references(() => vendas.id),
  produtoId: uuid("produto_id").notNull().references(() => produtos.id),
  nome: text("nome").notNull(),
  unidade: text("unidade").notNull(),
  quantidade: integer("quantidade").notNull(),
  precoCentavos: integer("preco_centavos").notNull(),
  custoCentavos: integer("custo_centavos").notNull(),
  totalCentavos: integer("total_centavos").notNull(),
}, (t) => [index("itens_seq").on(t.seq), index("itens_venda").on(t.vendaId)]);

export const movimentos = pgTable("movimentos", {
  ...base(),
  produtoId: uuid("produto_id").notNull().references(() => produtos.id),
  vendaId: uuid("venda_id").references(() => vendas.id),
  tipo: text("tipo", { enum: ["entrada", "venda", "cancelamento", "ajuste"] }).notNull(),
  quantidade: integer("quantidade").notNull(),
  custoCentavos: integer("custo_centavos"),
  observacao: text("observacao"),
}, (t) => [index("movimentos_seq").on(t.seq), index("movimentos_produto").on(t.produtoId)]);

export const pagamentos = pgTable("pagamentos", {
  ...base(),
  clienteId: uuid("cliente_id").references(() => clientes.id),
  vendaId: uuid("venda_id").references(() => vendas.id),
  forma: text("forma").notNull(),
  bomPara: date("bom_para", { mode: "string" }),
  depositadoEm: instante("depositado_em"),
  valorCentavos: integer("valor_centavos").notNull(),
  observacao: text("observacao"),
  canceladoEm: instante("cancelado_em"),
}, (t) => [index("pagamentos_seq").on(t.seq), index("pagamentos_cliente").on(t.clienteId)]);

export const configuracoes = pgTable("configuracoes", {
  ...base(),
  nome: text("nome").notNull(),
  documento: text("documento"),
  telefone: text("telefone"),
  chavePix: text("chave_pix"),
  titularPix: text("titular_pix"),
  tipoChavePix: text("tipo_chave_pix", { enum: ["celular", "cpf", "cnpj", "email", "aleatoria"] }),
  mensagem: text("mensagem"),
  logoId: uuid("logo_id"),
  prazoFiadoDias: integer("prazo_fiado_dias").notNull(),
  formas: text("formas").array().notNull(),
  lojaAtiva: boolean("loja_ativa").notNull().default(false),
}, (t) => [index("configuracoes_seq").on(t.seq)]);

export const encomendas = pgTable("encomendas", {
  ...base(),
  clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
  dataEntrega: date("data_entrega", { mode: "string" }).notNull(),
  itens: jsonb("itens").$type<{ produtoId: string; nome: string; unidade: string; quantidade: number; precoCentavos: number }[]>().notNull(),
  descontoCentavos: integer("desconto_centavos").notNull(),
  observacao: text("observacao"),
  entregueEm: instante("entregue_em"),
  vendaId: uuid("venda_id").references(() => vendas.id),
  canceladaEm: instante("cancelada_em"),
}, (t) => [index("encomendas_seq").on(t.seq)]);

/** Carrinhos enviados pela página pública. */
export const pedidos = pgTable("pedidos", {
  ...base(),
  nome: text("nome").notNull(),
  telefone: text("telefone").notNull(),
  propriedade: text("propriedade"),
  municipio: text("municipio"),
  desejadaPara: date("desejada_para", { mode: "string" }),
  observacao: text("observacao"),
  itens: jsonb("itens").$type<{ produtoId: string; nome: string; unidade: string; quantidade: number; precoCentavos: number }[]>().notNull(),
  atendidoEm: instante("atendido_em"),
  vendaId: uuid("venda_id").references(() => vendas.id),
  encomendaId: uuid("encomenda_id").references(() => encomendas.id),
  recusadoEm: instante("recusado_em"),
}, (t) => [index("pedidos_seq").on(t.seq)]);

/** Aparelhos que pediram o lembrete diário. Não sincroniza: é assunto do servidor. */
export const inscricoes = pgTable("inscricoes", {
  endpoint: text("endpoint").primaryKey(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  hora: integer("hora").notNull(),
  fuso: text("fuso").notNull(),
  origem: text("origem").notNull(),
  ultimoDia: date("ultimo_dia", { mode: "string" }),
});

/** Chaves geradas pelo próprio servidor na primeira vez que precisa delas. */
export const segredos = pgTable("segredos", { chave: text("chave").primaryKey(), valor: text("valor").notNull() });
