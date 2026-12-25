CREATE TABLE "configuracoes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone NOT NULL,
	"atualizado_em" timestamp (3) with time zone NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"nome" text NOT NULL,
	"documento" text,
	"telefone" text,
	"chave_pix" text,
	"titular_pix" text,
	"mensagem" text,
	"logo_id" uuid,
	"prazo_fiado_dias" integer NOT NULL,
	"formas" text[] NOT NULL
);
--> statement-breakpoint
CREATE INDEX "configuracoes_seq" ON "configuracoes" USING btree ("seq");