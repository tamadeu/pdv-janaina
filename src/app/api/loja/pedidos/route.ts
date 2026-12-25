import { after } from "next/server";
import { reais } from "@/lib/formato";
import { avisarPedido } from "@/server/avisos";
import { ipDoCliente, Limite } from "@/server/limite";
import { criarPedido, envioSchema } from "@/server/loja";

const HORA = 60 * 60_000;
// Folgado: no celular, muita gente sai pelo mesmo endereço da operadora.
const porEndereco = new Limite(15, HORA);
const noTotal = new Limite(60, HORA);
const erro = (motivo: string, status: number) => Response.json({ motivo }, { status });

export async function POST(req: Request) {
  const ip = ipDoCliente(req);
  if (porEndereco.cheio(ip) || noTotal.cheio("todos")) return erro("muitos", 429);
  const texto = await req.text();
  if (texto.length > 40_000) return erro("invalido", 413);
  let json: unknown = null;
  try {
    json = JSON.parse(texto);
  } catch {}
  const envio = envioSchema.safeParse(json);
  if (!envio.success) return erro("invalido", 400);
  const r = await criarPedido(envio.data);
  if (r.tipo !== "ok") return erro(r.tipo, r.tipo === "mudou" ? 409 : r.tipo === "lotada" ? 503 : 403);
  if (r.novo) {
    porEndereco.contar(ip);
    noTotal.contar("todos");
    after(() => avisarPedido(envio.data.nome, reais(r.total)));
  }
  return Response.json({ ok: true });
}
