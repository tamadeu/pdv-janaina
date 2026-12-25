import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const global_ = globalThis as unknown as { banco?: NodePgDatabase };

/** Só conecta no primeiro uso, para o build não precisar de banco. */
export function banco() {
  if (!process.env.DATABASE_URL) throw new Error("Defina DATABASE_URL.");
  return (global_.banco ??= drizzle(new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })));
}
