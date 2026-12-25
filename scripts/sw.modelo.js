// Gerado por scripts/gerar-sw.mjs. Edite scripts/sw.modelo.js.
const CACHE = "pdv-" + __VERSAO__;
const ARQUIVOS = __ARQUIVOS__;

// A versão inteira entra no cache de uma vez: se um arquivo falhar, a versão antiga continua valendo.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith("pdv-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "ativar") self.skipWaiting();
});

// Cache primeiro: com sinal ruim, esperar a rede travaria a abertura do app.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // Só o app abre do cache; a página pública (/loja) vem sempre da rede.
  const chave = url.pathname;
  if (!ARQUIVOS.includes(chave) || e.request.headers.has("RSC")) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(chave)).then((r) => r ?? fetch(e.request)));
});

self.addEventListener("push", (e) => {
  const { titulo, corpo, tela } = e.data?.json() ?? { titulo: "PDV Janaina", corpo: "" };
  e.waitUntil(self.registration.showNotification(titulo, { body: corpo, icon: "/icone-192.png", lang: "pt-BR", tag: tela ?? "vencimentos", renotify: true, data: { tela: tela ?? "vencimentos" } }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = `/?tela=${encodeURIComponent(e.notification.data?.tela ?? "vencimentos")}`;
  e.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async ([aberta]) => {
      if (!aberta) return self.clients.openWindow(destino);
      await aberta.focus();
      return aberta.navigate(destino);
    }),
  );
});
