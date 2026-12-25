import { gravarMeta, lerMeta } from "./db-local";

/** Hora do lembrete neste aparelho; null quando desligado. */
export const lerHoraDoAviso = () => lerMeta<number | null>("horaAviso", null);
export const avisosPossiveis = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const cabecalhos = { "Content-Type": "application/json" };

async function registrar(inscricao: PushSubscription, hora: number, confirmar: boolean) {
  const { endpoint, keys } = inscricao.toJSON();
  return fetch("/api/avisos", {
    method: "PUT",
    headers: cabecalhos,
    body: JSON.stringify({
      endpoint, p256dh: keys?.p256dh, auth: keys?.auth, hora, confirmar,
      fuso: Intl.DateTimeFormat().resolvedOptions().timeZone, origem: location.origin,
    }),
  });
}

async function inscrever() {
  const sw = await navigator.serviceWorker.ready;
  const atual = await sw.pushManager.getSubscription();
  if (atual) return atual;
  const r = await fetch("/api/avisos");
  if (!r.ok) throw new Error(`avisos ${r.status}`);
  const { chave } = (await r.json()) as { chave: string };
  return sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
}

/** Devolve a mensagem de erro, ou null se deu certo. */
export async function ligarAvisos(hora: number): Promise<string | null> {
  if ((await Notification.requestPermission()) !== "granted") return "As notificações estão bloqueadas. Libere para este app nas configurações do celular.";
  try {
    const novo = (await lerHoraDoAviso()) === null;
    const r = await registrar(await inscrever(), hora, novo);
    if (!r.ok) throw new Error(`avisos ${r.status}`);
  } catch (e) {
    console.error(e);
    return navigator.onLine ? "Não foi possível ligar os lembretes agora. Tente de novo daqui a pouco." : "Ligar os lembretes precisa de internet.";
  }
  await gravarMeta("horaAviso", hora);
  return null;
}

export async function desligarAvisos() {
  await gravarMeta("horaAviso", null);
  if (!avisosPossiveis()) return;
  const inscricao = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!inscricao) return;
  await fetch("/api/avisos", { method: "DELETE", headers: cabecalhos, body: JSON.stringify({ endpoint: inscricao.endpoint }) }).catch(() => {});
  await inscricao.unsubscribe();
}

/** O navegador pode trocar a inscrição sozinho; ao abrir o app, o servidor recebe a atual. */
export async function renovarAvisos() {
  const hora = await lerHoraDoAviso();
  if (hora === null || !navigator.onLine || !avisosPossiveis() || Notification.permission !== "granted") return;
  try {
    await registrar(await inscrever(), hora, false);
  } catch (e) {
    console.error("lembretes não renovados", e);
  }
}
