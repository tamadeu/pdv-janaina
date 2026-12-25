import { createHash, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE = "pdv_sessao";
const DIAS = 180;

function config() {
  const senha = process.env.APP_SENHA ?? "";
  const segredo = process.env.SESSION_SECRET ?? "";
  if (senha.length < 8) throw new Error("Defina APP_SENHA com pelo menos 8 caracteres.");
  if (segredo.length < 32) throw new Error("Defina SESSION_SECRET com pelo menos 32 caracteres.");
  return { senha, segredo };
}
const hash = (...partes: string[]) => createHash("sha256").update(JSON.stringify(partes)).digest();
/** A senha entra na chave: trocar a senha derruba as sessões antigas. */
const chave = () => {
  const { senha, segredo } = config();
  return hash(segredo, senha);
};

export const senhaCorreta = (tentativa: string) => timingSafeEqual(hash(tentativa), hash(config().senha));

export async function abrirSessao() {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${DIAS}d`).sign(chave());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DIAS * 86400,
  });
}
export const fecharSessao = async () => void (await cookies()).delete(COOKIE);

export async function autenticado() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return false;
  const k = chave();
  return jwtVerify(token, k, { algorithms: ["HS256"] }).then(() => true, () => false);
}
