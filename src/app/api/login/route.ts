import { z } from "zod";
import { abrirSessao, fecharSessao, senhaCorreta } from "@/server/auth";

const JANELA = 15 * 60_000;
const MAXIMO = 10;
const falhas = new Map<string, number[]>();

export async function POST(req: Request) {
  // O último endereço é o que o proxy da frente (Traefik) anotou; os anteriores o cliente pode inventar.
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
  const agora = Date.now();
  for (const [k, v] of falhas) if (agora - v[v.length - 1] > JANELA) falhas.delete(k);
  const recentes = (falhas.get(ip) ?? []).filter((t) => agora - t < JANELA);
  if (recentes.length >= MAXIMO) return Response.json({ erro: "muitas tentativas" }, { status: 429 });

  const corpo = z.object({ senha: z.string().max(200) }).safeParse(await req.json().catch(() => null));
  if (!corpo.success || !senhaCorreta(corpo.data.senha)) {
    falhas.set(ip, [...recentes, agora]);
    return Response.json({ erro: "senha incorreta" }, { status: 401 });
  }
  falhas.delete(ip);
  await abrirSessao();
  return Response.json({ ok: true });
}

export async function DELETE() {
  await fecharSessao();
  return Response.json({ ok: true });
}
