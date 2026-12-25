CREATE TABLE "encomendas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"cliente_id" uuid NOT NULL,
	"data_entrega" date NOT NULL,
	"itens" jsonb NOT NULL,
	"desconto_centavos" integer NOT NULL,
	"observacao" text,
	"entregue_em" timestamp (3) with time zone,
	"venda_id" uuid,
	"cancelada_em" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "encomendas" ADD CONSTRAINT "encomendas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encomendas" ADD CONSTRAINT "encomendas_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "encomendas_seq" ON "encomendas" USING btree ("seq");