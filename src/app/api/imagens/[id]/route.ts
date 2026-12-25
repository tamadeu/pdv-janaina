import { eq } from "drizzle-orm";
import { z } from "zod";
import { autenticado } from "@/server/auth";
import { banco } from "@/server/db";
import { imagens } from "@/server/schema";

const MAXIMO = 2 * 1024 * 1024;
type Contexto = { params: Promise<{ id: string }> };
const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status });

export async function PUT(req: Request, { params }: Contexto) {
  if (!(await autenticado())) return erro("sessão", 401);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return erro("id inválido", 400);
  if (Number(req.headers.get("content-length") ?? 0) > MAXIMO) return erro("imagem grande demais", 413);
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > MAXIMO) return erro("imagem grande demais", 413);
  if (bytes.subarray(0, 3).toString("hex") !== "ffd8ff") return erro("só JPEG", 415);
  // Reenviar a mesma foto não muda nada.
  await banco().insert(imagens).values({ id: id.data, bytes }).onConflictDoNothing();
  return Response.json({ ok: true });
}

export async function GET(_req: Request, { params }: Contexto) {
  if (!(await autenticado())) return erro("sessão", 401);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return erro("id inválido", 400);
  const [imagem] = await banco().select({ bytes: imagens.bytes }).from(imagens).where(eq(imagens.id, id.data));
  if (!imagem) return erro("não encontrada", 404);
  return new Response(new Uint8Array(imagem.bytes), {
    headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
