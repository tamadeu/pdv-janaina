/** O último endereço é o que o proxy da frente (Traefik) anotou; os anteriores o cliente pode inventar. */
export const ipDoCliente = (req: Request) => req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";

/** Contagem por chave numa janela de tempo. Vive na memória: reiniciar o servidor zera. */
export class Limite {
  private marcas = new Map<string, number[]>();
  constructor(private maximo: number, private janela: number) {}
  cheio(chave: string) {
    const agora = Date.now();
    for (const [k, v] of this.marcas) {
      const recentes = v.filter((t) => agora - t < this.janela);
      if (recentes.length) this.marcas.set(k, recentes);
      else this.marcas.delete(k);
    }
    return (this.marcas.get(chave)?.length ?? 0) >= this.maximo;
  }
  contar(chave: string) {
    this.marcas.set(chave, [...(this.marcas.get(chave) ?? []), Date.now()]);
  }
  zerar(chave: string) {
    this.marcas.delete(chave);
  }
}
