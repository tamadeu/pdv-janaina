/** Quando o servidor sobe: aplica as migrações pendentes e liga o relógio dos lembretes. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { banco } = await import("./server/db");
  await migrate(banco(), { migrationsFolder: "drizzle" });
  const { iniciarAvisosDiarios } = await import("./server/avisos");
  iniciarAvisosDiarios();
}
