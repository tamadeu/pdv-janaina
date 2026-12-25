import { sql } from "drizzle-orm";
import { banco } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await banco().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
