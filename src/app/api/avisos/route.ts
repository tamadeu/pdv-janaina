import { eq } from "drizzle-orm";
import { z } from "zod";
import { autenticado } from "@/server/auth";
import { chavesPush, enviarAviso } from "@/server/avisos";
import { banco } from "@/server/db";
import { inscricoes } from "@/server/schema";

const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status });
const https = z.url({ protocol: /^https$/ }).max(2000);
const fusoValido = (f: string) => {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: f });
    return true;
  } catch {
    return false;
  }
};
const pedido = z.object({
  endpoint: https,
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(100),
  hora: z.number().int().min(0).max(23),
  fuso: z.string().max(100).refine(fusoValido),
  origem: https,
  confirmar: z.boolean(),
});

export async function GET() {
  if (!(await autenticado())) return erro("sessão", 401);
  return Response.json({ chave: (await chavesPush()).publicKey });
}

export async function PUT(req: Request) {
  if (!(await autenticado())) return erro("sessão", 401);
  const corpo = pedido.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return erro("dados inválidos", 400);
  const { confirmar, ...dados } = corpo.data;
  const [salva] = await banco().insert(inscricoes).values(dados).onConflictDoUpdate({ target: inscricoes.endpoint, set: dados }).returning();
  if (confirmar) {
    try {
      const entregue = await enviarAviso(salva, { titulo: "Lembretes ligados", corpo: `Os vencimentos chegam aqui por volta das ${dados.hora}h.` });
      if (!entregue) return erro("aparelho recusado", 502);
    } catch (e) {
      console.error("aviso de confirmação", e);
      return erro("serviço de notificações não respondeu", 502);
    }
  }
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!(await autenticado())) return erro("sessão", 401);
  const corpo = z.object({ endpoint: z.string().max(2000) }).safeParse(await req.json().catch(() => null));
  if (!corpo.success) return erro("dados inválidos", 400);
  await banco().delete(inscricoes).where(eq(inscricoes.endpoint, corpo.data.endpoint));
  return Response.json({ ok: true });
}
