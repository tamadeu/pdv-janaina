// Roda depois do `next build`: escreve public/sw.js com a lista de arquivos desta versão.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const listar = (pasta) =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listar(join(pasta, e.name)) : [join(pasta, e.name)]));

const estaticos = listar(".next/static")
  .filter((f) => !f.endsWith(".map") && !f.endsWith(".woff"))
  .map((f) => "/_next/static/" + relative(".next/static", f).replaceAll("\\", "/"));
const versao = readFileSync(".next/BUILD_ID", "utf8").trim();
const arquivos = ["/", "/manifest.webmanifest", "/icone-192.png", ...estaticos];

writeFileSync(
  "public/sw.js",
  readFileSync("scripts/sw.modelo.js", "utf8").replace("__VERSAO__", JSON.stringify(versao)).replace("__ARQUIVOS__", JSON.stringify(arquivos)),
);
console.log(`service worker: ${arquivos.length} arquivos, versão ${versao}`);
