/** Aplica as migrações pendentes quando o servidor sobe. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { banco } = await import("./server/db");
  await migrate(banco(), { migrationsFolder: "drizzle" });
}
