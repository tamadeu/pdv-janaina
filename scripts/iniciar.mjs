// Sobe o build standalone fora do Docker, com os arquivos que o Next não copia sozinho.
import { cpSync } from "node:fs";

try {
  process.loadEnvFile(".env");
} catch {}
cpSync("public", ".next/standalone/public", { recursive: true });
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
await import("../.next/standalone/server.js");
