CREATE SEQUENCE "public"."sync_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"nome" text NOT NULL,
	"propriedade" text,
	"telefone" text,
	"municipio" text,
	"referencia" text,
	"latitude" double precision,
	"longitude" double precision,
	"observacao" text,
	"ativo" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "itens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"venda_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"unidade" text NOT NULL,
	"quantidade" integer NOT NULL,
	"preco_centavos" integer NOT NULL,
	"custo_centavos" integer NOT NULL,
	"total_centavos" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimentos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"produto_id" uuid NOT NULL,
	"venda_id" uuid,
	"tipo" text NOT NULL,
	"quantidade" integer NOT NULL,
	"custo_centavos" integer,
	"observacao" text
);
--> statement-breakpoint
CREATE TABLE "pagamentos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"cliente_id" uuid,
	"venda_id" uuid,
	"forma" text NOT NULL,
	"valor_centavos" integer NOT NULL,
	"observacao" text,
	"cancelado_em" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "produtos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"nome" text NOT NULL,
	"codigo" text,
	"categoria" text,
	"unidade" text NOT NULL,
	"preco_centavos" integer NOT NULL,
	"custo_centavos" integer NOT NULL,
	"estoque_minimo" integer NOT NULL,
	"ativo" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vendas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"numero" integer NOT NULL,
	"cliente_id" uuid,
	"subtotal_centavos" integer NOT NULL,
	"desconto_centavos" integer NOT NULL,
	"total_centavos" integer NOT NULL,
	"vencimento" date,
	"observacao" text,
	"cancelada_em" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "itens" ADD CONSTRAINT "itens_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "itens" ADD CONSTRAINT "itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos" ADD CONSTRAINT "movimentos_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos" ADD CONSTRAINT "movimentos_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clientes_seq" ON "clientes" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "itens_seq" ON "itens" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "itens_venda" ON "itens" USING btree ("venda_id");--> statement-breakpoint
CREATE INDEX "movimentos_seq" ON "movimentos" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "movimentos_produto" ON "movimentos" USING btree ("produto_id");--> statement-breakpoint
CREATE INDEX "pagamentos_seq" ON "pagamentos" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "pagamentos_cliente" ON "pagamentos" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "produtos_seq" ON "produtos" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "vendas_seq" ON "vendas" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "vendas_cliente" ON "vendas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "vendas_criado" ON "vendas" USING btree ("criado_em");