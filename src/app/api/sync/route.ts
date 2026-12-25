import { z } from "zod";
import { mudancasSchema } from "@/lib/dominio";
import { autenticado } from "@/server/auth";
import { enviar, receber } from "@/server/sincronizar";

const pedido = z.object({ cursor: z.number().int().min(0), mudancas: mudancasSchema });

export async function POST(req: Request) {
  if (!(await autenticado())) return Response.json({ erro: "sessão" }, { status: 401 });
  const corpo = pedido.safeParse(await req.json().catch(() => null));
  if (!corpo.success) {
    console.error("sync recusado", z.prettifyError(corpo.error));
    return Response.json({ erro: "dados inválidos", detalhe: z.prettifyError(corpo.error) }, { status: 400 });
  }
  await receber(corpo.data.mudancas);
  return Response.json(await enviar(corpo.data.cursor));
}
