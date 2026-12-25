"use client";

import { ArrowLeft, CircleCheck, MessageCircle, Minus, Package, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { totalItem } from "@/lib/dominio";
import { combina, dataCurta, dia, lerQuantidade, qtd, reais, textoQuantidade, whatsapp } from "@/lib/formato";
import { cn } from "@/lib/utils";
import type { DadosDaLoja, Envio, ProdutoDaLoja } from "@/server/loja";
import { Busca, Campo } from "./campos";

type Rascunho = { id: string | null; itens: Record<string, number>; nome: string; telefone: string; propriedade: string; municipio: string; observacao: string; desejadaPara: string };
const VAZIO: Rascunho = { id: null, itens: {}, nome: "", telefone: "", propriedade: "", municipio: "", observacao: "", desejadaPara: "" };

/** Fica no navegador do cliente: fechar a página não perde o carrinho, e os dados voltam no próximo pedido. */
const ouvintes = new Set<() => void>();
let atual: Rascunho | undefined;
function ler(): Rascunho {
  if (atual) return atual;
  try {
    atual = { ...VAZIO, ...JSON.parse(localStorage.getItem("loja") ?? "{}") };
  } catch {
    atual = VAZIO;
  }
  return atual!;
}
/** Qualquer mudança no pedido pede um id novo; só a repetição do mesmo envio mantém o antigo. */
function mudar(m: Partial<Rascunho>) {
  atual = { ...ler(), id: null, ...m };
  try {
    localStorage.setItem("loja", JSON.stringify(atual));
  } catch {}
  ouvintes.forEach((f) => f());
}
const useRascunho = () => useSyncExternalStore((f) => (ouvintes.add(f), () => void ouvintes.delete(f)), ler, () => VAZIO);

const mudarQuantidade = (produtoId: string, quantidade: number) => {
  const itens = { ...ler().itens };
  if (quantidade > 0) itens[produtoId] = Math.min(quantidade, 100_000_000);
  else delete itens[produtoId];
  mudar({ itens });
};

type Linha = { produto: ProdutoDaLoja; quantidade: number };
type Enviado = { linhas: Linha[]; total: number; desejadaPara: string };

export function Loja({ nome, telefone, logoId, produtos }: DadosDaLoja) {
  const rascunho = useRascunho();
  const [etapa, setEtapa] = useState<"produtos" | "enviar">("produtos");
  const [enviado, setEnviado] = useState<Enviado | null>(null);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);

  // Produto que saiu da página some do carrinho.
  const linhas = produtos.flatMap((produto) => (rascunho.itens[produto.id] ? [{ produto, quantidade: rascunho.itens[produto.id] }] : []));
  const total = linhas.reduce((s, l) => s + totalItem(l.produto.precoCentavos, l.quantidade), 0);
  const categorias = [...new Set(produtos.map((p) => p.categoria).filter((c) => c !== null))].sort();
  const visiveis = produtos.filter((p) => (!categoria || p.categoria === categoria) && combina(busca, p.nome, p.categoria));
  const irPara = (e: typeof etapa) => { setEtapa(e); window.scrollTo(0, 0); };

  if (enviado) return <Confirmacao nome={nome} telefone={telefone} enviado={enviado} onNovo={() => { setEnviado(null); irPara("produtos"); }} />;
  if (etapa === "enviar" && linhas.length)
    return <Enviar loja={nome} linhas={linhas} total={total} onVoltar={() => irPara("produtos")} onEnviado={(e) => { setEnviado(e); window.scrollTo(0, 0); }} />;

  return (
    <main className={cn("mx-auto min-h-dvh max-w-lg px-4 pb-8", linhas.length && "pb-28")}>
      <header className="flex items-center gap-3 py-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- já vem reduzida do banco */}
        {logoId && <img src={`/api/loja/imagens/${logoId}`} alt="" className="size-16 shrink-0 rounded-md bg-card object-contain p-1" />}
        <div>
          <h1 className="text-2xl leading-tight font-bold text-primary">{nome}</h1>
          <p className="text-muted-foreground">Escolha os produtos e envie seu pedido.</p>
        </div>
      </header>
      <div className="grid gap-3">
        {produtos.length > 8 && <Busca valor={busca} onValor={setBusca} dica="Buscar produto" />}
        {categorias.length > 1 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {[null, ...categorias].map((c) => <Button key={c ?? ""} size="sm" variant={c === categoria ? "default" : "secondary"} aria-pressed={c === categoria} onClick={() => setCategoria(c)}>{c ?? "Tudo"}</Button>)}
          </div>
        )}
        {visiveis.length === 0 && <p className="py-6 text-muted-foreground">{produtos.length ? "Nenhum produto encontrado." : "Ainda não há produtos por aqui."}</p>}
        <ul className="divide-y overflow-hidden rounded-lg bg-card">
          {visiveis.map((p) => (
            <li key={p.id} className={cn("flex items-center gap-3 px-4 py-3", rascunho.itens[p.id] && "bg-accent")}>
              <span className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element -- já vem reduzida do banco */}
                {p.imagemId ? <img src={`/api/loja/imagens/${p.imagemId}`} alt="" loading="lazy" className="size-full object-cover" /> : <Package className="size-6 opacity-60" aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="leading-snug font-semibold">{p.nome}</p>
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <p>{reais(p.precoCentavos)} / {p.unidade}</p>
                  <div className="ml-auto"><Quantidade produto={p} valor={rascunho.itens[p.id] ?? 0} /></div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {linhas.length > 0 && (
        <div className="rodape-seguro fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg px-3 pt-3">
          <Button size="lg" className="h-16 w-full justify-between shadow-lg" onClick={() => irPara("enviar")}>
            <span>Continuar ({linhas.length} {linhas.length === 1 ? "item" : "itens"})</span>
            <span className="font-placa text-2xl font-bold">{reais(total)}</span>
          </Button>
        </div>
      )}
    </main>
  );
}

function Quantidade({ produto, valor }: { produto: ProdutoDaLoja; valor: number }) {
  // Texto próprio enquanto digita, para aceitar "2," a caminho de "2,5".
  const [digitando, setDigitando] = useState<string | null>(null);
  if (!valor && digitando === null)
    return <Button size="icon" variant="outline" className="bg-card" aria-label={`Adicionar ${produto.nome}`} onClick={() => mudarQuantidade(produto.id, 1000)}><Plus /></Button>;
  return (
    <div className="-mr-2 flex shrink-0 items-center">
      <Button size="icon" variant="ghost" className="w-10" aria-label={`Tirar um ${produto.nome}`} onClick={() => mudarQuantidade(produto.id, valor - 1000)}><Minus /></Button>
      <Input
        aria-label={`Quantidade de ${produto.nome}`}
        inputMode="decimal"
        className="w-14 px-1 text-center font-semibold"
        value={digitando ?? textoQuantidade(valor)}
        onFocus={(e) => { const c = e.target; setDigitando(textoQuantidade(valor)); requestAnimationFrame(() => c.select()); }}
        onChange={(e) => { setDigitando(e.target.value); const q = lerQuantidade(e.target.value); if (q !== null && q > 0) mudarQuantidade(produto.id, q); }}
        onBlur={(e) => { if ((lerQuantidade(e.target.value) ?? 0) <= 0) mudarQuantidade(produto.id, 0); setDigitando(null); }}
      />
      <Button size="icon" variant="ghost" className="w-10 text-primary" aria-label={`Mais um ${produto.nome}`} onClick={() => mudarQuantidade(produto.id, valor + 1000)}><Plus /></Button>
    </div>
  );
}

const ERROS: Record<string, string> = {
  mudou: "Algum preço ou produto mudou enquanto você montava o pedido. Confira o novo total e envie de novo.",
  muitos: "Foram muitos pedidos seguidos. Tente de novo daqui a uma hora ou chame no WhatsApp.",
  fechada: "Esta página parou de receber pedidos. Chame no WhatsApp.",
  lotada: "Não estamos conseguindo receber mais pedidos agora. Chame no WhatsApp.",
  invalido: "Confira os dados: nome, WhatsApp com DDD e quantidades.",
};

function Enviar({ loja, linhas, total, onVoltar, onEnviado }: { loja: string; linhas: Linha[]; total: number; onVoltar: () => void; onEnviado: (e: Enviado) => void }) {
  const r = useRascunho();
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campo = (k: "nome" | "telefone" | "propriedade" | "municipio" | "observacao" | "desejadaPara") => ({ value: r[k], onChange: (e: { target: { value: string } }) => mudar({ [k]: e.target.value }) });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!whatsapp(r.telefone)) return setErro("Informe o WhatsApp com DDD, para confirmarmos o pedido.");
    setErro(null);
    setEnviando(true);
    // O mesmo id em toda tentativa: se a resposta se perder no caminho, reenviar não duplica.
    const id = r.id ?? crypto.randomUUID();
    mudar({ id });
    const envio: Envio = {
      id, nome: r.nome, telefone: r.telefone, propriedade: r.propriedade, municipio: r.municipio, observacao: r.observacao, desejadaPara: r.desejadaPara || null,
      itens: linhas.map((l) => ({ produtoId: l.produto.id, quantidade: l.quantidade })), totalVisto: total,
    };
    try {
      const resposta = await fetch("/api/loja/pedidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(envio), signal: AbortSignal.timeout(30_000) });
      if (resposta.ok) {
        onEnviado({ linhas, total, desejadaPara: r.desejadaPara });
        mudar({ itens: {}, observacao: "", desejadaPara: "" });
        return;
      }
      const { motivo } = (await resposta.json().catch(() => ({}))) as { motivo?: string };
      if (motivo === "mudou") router.refresh();
      setErro(ERROS[motivo ?? ""] ?? "O pedido não foi enviado. Tente de novo daqui a pouco.");
    } catch {
      setErro("Sem conexão. O pedido continua aqui; tente de novo quando houver sinal.");
    }
    setEnviando(false);
  }

  return (
    <main className="mx-auto min-h-dvh max-w-lg px-4 pb-8">
      <header className="flex min-h-16 items-center gap-1">
        <button aria-label="Voltar aos produtos" onClick={onVoltar} className="-ml-3 grid size-12 place-items-center rounded-md"><ArrowLeft className="size-6" /></button>
        <h1 className="text-2xl font-bold">Seu pedido</h1>
      </header>
      <form className="grid gap-4" onSubmit={enviar}>
        <section className="picote grid gap-3 bg-card px-4 pb-4">
          <Itens linhas={linhas} />
          <p className="flex items-baseline justify-between"><span className="text-lg font-semibold">Total</span><span className="font-placa text-4xl font-bold">{reais(total)}</span></p>
        </section>
        <Campo rotulo="Seu nome">{(i) => <Input id={i} required minLength={2} maxLength={100} autoComplete="name" {...campo("nome")} />}</Campo>
        <Campo rotulo="WhatsApp com DDD">{(i) => <Input id={i} type="tel" required maxLength={40} autoComplete="tel-national" {...campo("telefone")} />}</Campo>
        <Campo rotulo="Fazenda ou loja">{(i) => <Input id={i} maxLength={100} autoComplete="organization" {...campo("propriedade")} />}</Campo>
        <Campo rotulo="Cidade">{(i) => <Input id={i} maxLength={100} autoComplete="address-level2" {...campo("municipio")} />}</Campo>
        <Campo rotulo="Para quando?" dica="Se não tiver pressa, deixe em branco. A data é combinada depois.">{(i) => <Input id={i} type="date" min={dia()} {...campo("desejadaPara")} />}</Campo>
        <Campo rotulo="Observação">{(i) => <Textarea id={i} maxLength={500} {...campo("observacao")} />}</Campo>
        {erro && <p role="alert" className="font-medium text-destructive">{erro}</p>}
        <Button size="lg" className="h-16" disabled={enviando}>{enviando ? "Enviando" : "Enviar pedido"}</Button>
        <p className="text-sm text-muted-foreground">Você não paga nada agora. {loja} recebe seus dados só para confirmar e entregar o pedido.</p>
      </form>
    </main>
  );
}

const Itens = ({ linhas }: { linhas: Linha[] }) => (
  <ul className="divide-y border-b">
    {linhas.map(({ produto: p, quantidade }) => (
      <li key={p.id} className="flex items-baseline justify-between gap-3 py-2">
        <span><span className="block font-medium">{p.nome}</span><span className="text-muted-foreground">{qtd(quantidade, p.unidade)} a {reais(p.precoCentavos)}</span></span>
        <span className="font-semibold">{reais(totalItem(p.precoCentavos, quantidade))}</span>
      </li>
    ))}
  </ul>
);

function Confirmacao({ nome, telefone, enviado, onNovo }: { nome: string; telefone: string | null; enviado: Enviado; onNovo: () => void }) {
  const zap = whatsapp(telefone);
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-start gap-4 px-4 py-8">
      <CircleCheck className="size-12 text-pago" aria-hidden />
      <div>
        <h1 className="text-3xl font-bold">Pedido enviado</h1>
        <p className="mt-1 text-lg">{nome} vai conferir e confirmar com você pelo WhatsApp.</p>
      </div>
      <section className="picote grid gap-3 bg-card px-4 pb-4">
        <Itens linhas={enviado.linhas} />
        <p className="flex items-baseline justify-between"><span className="text-lg font-semibold">Total</span><span className="font-placa text-3xl font-bold">{reais(enviado.total)}</span></p>
        {enviado.desejadaPara && <p>Pedido para {dataCurta(enviado.desejadaPara)}, a confirmar.</p>}
      </section>
      {zap && <Button size="lg" asChild><a href={`https://wa.me/${zap}?text=${encodeURIComponent("Olá! Acabei de enviar um pedido pela página.")}`} target="_blank" rel="noreferrer"><MessageCircle /> Falar no WhatsApp</a></Button>}
      <Button variant="secondary" onClick={onNovo}>Fazer outro pedido</Button>
    </main>
  );
}
