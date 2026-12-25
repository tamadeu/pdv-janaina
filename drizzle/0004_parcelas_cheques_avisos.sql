CREATE TABLE "inscricoes" (
	"endpoint" text PRIMARY KEY NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"hora" integer NOT NULL,
	"fuso" text NOT NULL,
	"origem" text NOT NULL,
	"ultimo_dia" date
);
--> statement-breakpoint
CREATE TABLE "segredos" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pagamentos" ADD COLUMN "bom_para" date;--> statement-breakpoint
ALTER TABLE "pagamentos" ADD COLUMN "depositado_em" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "vendas" ADD COLUMN "parcelas" jsonb;