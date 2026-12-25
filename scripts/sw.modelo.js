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
  const chave = e.request.mode === "navigate" ? "/" : url.pathname;
  if (!ARQUIVOS.includes(chave) || e.request.headers.has("RSC")) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(chave)).then((r) => r ?? fetch(e.request)));
});
