import { z } from "zod";
import { lerImagemDaLoja } from "@/server/loja";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  const bytes = id.success ? await lerImagemDaLoja(id.data) : null;
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    // Um dia, e não para sempre: o produto pode sair da página.
    headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=86400" },
  });
}
