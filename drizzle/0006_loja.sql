CREATE TABLE "pedidos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"nome" text NOT NULL,
	"telefone" text NOT NULL,
	"propriedade" text,
	"municipio" text,
	"desejada_para" date,
	"observacao" text,
	"itens" jsonb NOT NULL,
	"atendido_em" timestamp (3) with time zone,
	"venda_id" uuid,
	"encomenda_id" uuid,
	"recusado_em" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "loja_ativa" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "na_loja" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_encomenda_id_encomendas_id_fk" FOREIGN KEY ("encomenda_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pedidos_seq" ON "pedidos" USING btree ("seq");