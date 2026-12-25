CREATE TABLE "imagens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"bytes" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "imagem_id" uuid;