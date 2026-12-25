import { z } from "zod";
import { ipDoCliente, Limite } from "@/server/limite";
import { abrirSessao, fecharSessao, senhaCorreta } from "@/server/auth";

const falhas = new Limite(10, 15 * 60_000);

export async function POST(req: Request) {
  const ip = ipDoCliente(req);
  if (falhas.cheio(ip)) return Response.json({ erro: "muitas tentativas" }, { status: 429 });

  const corpo = z.object({ senha: z.string().max(200) }).safeParse(await req.json().catch(() => null));
  if (!corpo.success || !senhaCorreta(corpo.data.senha)) {
    falhas.contar(ip);
    return Response.json({ erro: "senha incorreta" }, { status: 401 });
  }
  falhas.zerar(ip);
  await abrirSessao();
  return Response.json({ ok: true });
}

export async function DELETE() {
  await fecharSessao();
  return Response.json({ ok: true });
}
