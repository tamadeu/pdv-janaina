"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { db } from "@/lib/db-local";
import { saldoPorProduto, UNIDADES, type Movimento, type Produto } from "@/lib/dominio";
import { combina, dataHora, lerQuantidade, qtd, reais, textoQuantidade } from "@/lib/formato";
import { acertarContagem, darEntrada, salvarProduto } from "@/lib/operacoes";
import { abrirGaveta, fecharGaveta, ir, voltar } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { CampoFoto, FotoProduto } from "../foto";
import { Busca, Cabecalho, Campo, CampoDinheiro, Gaveta, Lista, Vazio } from "../comuns";

const acabando = (p: Produto, saldo: number) => p.ativo && (saldo <= 0 || saldo <= p.estoqueMinimo);

export function ListaProdutos() {
  const [busca, setBusca] = useState("");
  const [soBaixo, setSoBaixo] = useState(false);
  const dados = useLiveQuery(async () => {
    const saldo = saldoPorProduto(await db.movimentos.toArray());
    return (await db.produtos.toArray()).map((p) => ({ ...p, saldo: saldo.get(p.id) ?? 0 })).sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, []);
  const novo = <Button size="sm" onClick={() => ir({ tela: "produto-form" })}><Plus /> Produto</Button>;
  const baixos = dados?.filter((p) => acabando(p, p.saldo)).length ?? 0;
  const visiveis = dados?.filter((p) => (!soBaixo || acabando(p, p.saldo)) && combina(busca, p.nome, p.codigo, p.categoria)) ?? [];
  const comFotos = dados?.some((p) => p.imagemId);
  return (
    <>
      <Cabecalho titulo="Produtos">{novo}</Cabecalho>
      <div className="grid gap-3 px-4">
        {dados?.length === 0 && <Vazio titulo="Nenhum produto ainda" texto="Cadastre o que você leva para vender, com preço, custo e quanto tem em estoque." />}
        {!!dados?.length && (
          <>
            <Busca valor={busca} onValor={setBusca} dica="Buscar por nome ou código" />
            {(baixos > 0 || soBaixo) && (
              <button aria-pressed={soBaixo} onClick={() => setSoBaixo(!soBaixo)} className="flex min-h-12 items-center justify-between rounded-lg bg-amarela px-4 text-left font-medium text-amarela-tinta">
                <span>{baixos} {baixos === 1 ? "produto para repor" : "produtos para repor"}</span>
                <span className="underline underline-offset-4">{soBaixo ? "Mostrar todos" : "Ver"}</span>
              </button>
            )}
            {visiveis.length === 0 && <p className="py-6 text-muted-foreground">Nenhum produto encontrado.</p>}
            <Lista>
              {visiveis.map((p) => (
                <li key={p.id}>
                  <button className={cn("flex w-full items-center gap-3 px-4 py-3 text-left", !p.ativo && "text-muted-foreground")} onClick={() => ir({ tela: "produto", id: p.id })}>
                    {comFotos && <FotoProduto id={p.imagemId} className="size-14" />}
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug font-semibold">{p.nome}</span>
                      <span className="block text-muted-foreground">{reais(p.precoCentavos)} / {p.unidade}{!p.ativo && ", fora de venda"}</span>
                    </span>
                    <span className={cn("rounded-sm px-2 py-0.5 text-lg font-semibold whitespace-nowrap", acabando(p, p.saldo) && "bg-amarela text-amarela-tinta")}>{qtd(p.saldo, p.unidade)}</span>
                  </button>
                </li>
              ))}
            </Lista>
          </>
        )}
      </div>
    </>
  );
}

const TIPOS: Record<Movimento["tipo"], string> = { entrada: "Entrada", venda: "Venda", cancelamento: "Venda cancelada", ajuste: "Contagem" };

export function DetalheProduto({ id }: { id: string }) {
  const dados = useLiveQuery(async () => {
    const produto = await db.produtos.get(id ?? "");
    if (!produto) return null;
    const movimentos = await db.movimentos.where("produtoId").equals(id).toArray();
    return { produto, movimentos: movimentos.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)), saldo: movimentos.reduce((s, m) => s + m.quantidade, 0) };
  }, [id]);
  const volta = { tela: "produtos" };
  if (!dados) return <><Cabecalho titulo="Produto" volta={volta} />{dados === null && <p className="px-4">Este produto não está neste celular.</p>}</>;
  const { produto: p, movimentos, saldo } = dados;
  const margem = p.precoCentavos > 0 ? Math.round(((p.precoCentavos - p.custoCentavos) / p.precoCentavos) * 100) : 0;
  return (
    <>
      <Cabecalho titulo={p.nome} volta={volta}><Button size="icon" variant="ghost" aria-label="Editar produto" onClick={() => ir({ tela: "produto-form", id })}><Pencil /></Button></Cabecalho>
      <div className="grid gap-4 px-4">
        {p.imagemId && <FotoProduto id={p.imagemId} nome={p.nome} className="h-64 w-full" />}
        <section className="grid gap-4 rounded-lg bg-card p-4">
          <div className="flex items-end justify-between">
            <span className="text-lg font-semibold">Em estoque</span>
            <span className={cn("font-placa text-4xl font-bold", saldo < 0 && "text-destructive")}>{qtd(saldo, p.unidade)}</span>
          </div>
          {saldo < 0 && <p className="text-destructive">Foi vendido mais do que constava. Dê entrada ou faça a contagem.</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => abrirGaveta("entrada")}>Dar entrada</Button>
            <Button variant="outline" onClick={() => abrirGaveta("contagem")}>Contar estoque</Button>
          </div>
          <dl className="grid grid-cols-3 gap-2 border-t pt-3">
            {[["Preço", reais(p.precoCentavos)], ["Custo", reais(p.custoCentavos)], ["Margem", `${margem}%`]].map(([n, v]) => <div key={n}><dt className="text-muted-foreground">{n}</dt><dd className="font-semibold">{v}</dd></div>)}
          </dl>
        </section>
        {movimentos.length > 0 && (
          <section className="grid gap-2">
            <h2 className="text-lg font-bold">Movimentação</h2>
            <Lista>
              {movimentos.slice(0, 60).map((m) => (
                <li key={m.id} className="flex items-center justify-between px-4 py-2.5">
                  <span><span className="block font-medium">{m.observacao ?? TIPOS[m.tipo]}</span><span className="text-muted-foreground">{dataHora(m.criadoEm)}</span></span>
                  <span className={cn("text-lg font-semibold", m.quantidade > 0 && "text-pago")}>{m.quantidade > 0 ? "+" : "−"} {qtd(Math.abs(m.quantidade))}</span>
                </li>
              ))}
            </Lista>
          </section>
        )}
      </div>
      <Gaveta nome="entrada" titulo="Dar entrada" descricao={p.nome}><Entrada produto={p} /></Gaveta>
      <Gaveta nome="contagem" titulo="Contar estoque" descricao={`O sistema diz ${qtd(saldo, p.unidade)}`}><Contagem produto={p} saldo={saldo} /></Gaveta>
    </>
  );
}

function Entrada({ produto }: { produto: Produto }) {
  const [quantidade, setQuantidade] = useState("");
  const [custo, setCusto] = useState(produto.custoCentavos);
  const [gravando, setGravando] = useState(false);
  const lida = lerQuantidade(quantidade);
  const valida = lida !== null && lida > 0;
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (!valida) return; setGravando(true); await darEntrada(produto, lida, custo); toast.success("Entrada gravada."); fecharGaveta(); }}>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo={`Quantidade (${produto.unidade})`}>{(id) => <Input id={id} inputMode="decimal" className="text-right font-semibold" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />}</Campo>
        <Campo rotulo={`Custo por ${produto.unidade}`}>{(id) => <CampoDinheiro id={id} valor={custo} onValor={setCusto} />}</Campo>
      </div>
      <Button size="lg" disabled={!valida || gravando}>Gravar entrada</Button>
    </form>
  );
}

function Contagem({ produto, saldo }: { produto: Produto; saldo: number }) {
  const [quantidade, setQuantidade] = useState("");
  const [gravando, setGravando] = useState(false);
  const lida = lerQuantidade(quantidade);
  const valida = lida !== null && lida >= 0;
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (!valida) return; setGravando(true); await acertarContagem(produto, lida); toast.success("Estoque acertado."); fecharGaveta(); }}>
      <Campo rotulo={`Quanto há de verdade (${produto.unidade})`}>{(id) => <Input id={id} inputMode="decimal" className="text-right font-semibold" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />}</Campo>
      {valida && lida !== saldo && <p className="font-medium">Diferença de {lida > saldo ? "+" : "−"}{qtd(Math.abs(lida - saldo), produto.unidade)}.</p>}
      <Button size="lg" disabled={!valida || gravando}>Acertar estoque</Button>
    </form>
  );
}

export function FormProduto({ id }: { id?: string }) {
  const dados = useLiveQuery(async () => ({
    atual: id ? await db.produtos.get(id) : undefined,
    categorias: [...new Set((await db.produtos.toArray()).map((p) => p.categoria).filter((c) => c !== null))].sort(),
  }), [id]);
  return dados ? <CamposProduto {...dados} /> : null;
}

function CamposProduto({ atual, categorias }: { atual?: Produto; categorias: string[] }) {
  const [f, setF] = useState({
    nome: atual?.nome ?? "", codigo: atual?.codigo ?? "", categoria: atual?.categoria ?? "", unidade: atual?.unidade ?? "un",
    precoCentavos: atual?.precoCentavos ?? 0, custoCentavos: atual?.custoCentavos ?? 0, minimo: atual?.estoqueMinimo ? textoQuantidade(atual.estoqueMinimo) : "", inicial: "", ativo: atual?.ativo ?? true,
  });
  const [imagemId, setImagemId] = useState(atual?.imagemId ?? null);
  const [naLoja, setNaLoja] = useState(atual?.naLoja !== false);
  const [foto, setFoto] = useState<ArrayBuffer>();
  const [gravando, setGravando] = useState(false);
  const muda = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  return (
    <>
      <Cabecalho titulo={atual ? "Editar produto" : "Novo produto"} volta={{ tela: "produtos" }}>{null}</Cabecalho>
      <form className="grid gap-4 px-4" onSubmit={async (e) => {
        e.preventDefault();
        const minimo = f.minimo.trim() ? lerQuantidade(f.minimo) : 0;
        const inicial = f.inicial.trim() ? lerQuantidade(f.inicial) : 0;
        if (minimo === null || minimo < 0 || inicial === null || inicial < 0) return toast.error("Confira as quantidades: use só números, como 12 ou 2,5.");
        if (!f.nome.trim() || !f.precoCentavos) return toast.error("Informe o nome e o preço de venda.");
        setGravando(true);
        const p = await salvarProduto({ nome: f.nome.trim(), codigo: f.codigo.trim() || null, categoria: f.categoria.trim() || null, unidade: f.unidade, precoCentavos: f.precoCentavos, custoCentavos: f.custoCentavos, estoqueMinimo: minimo, imagemId, naLoja, ativo: f.ativo }, atual, inicial, foto);
        toast.success("Produto salvo.");
        if (atual) voltar({ tela: "produto", id: p.id });
        else ir({ tela: "produto", id: p.id }, { trocar: true });
      }}>
        <CampoFoto imagemId={imagemId} foto={foto} onFoto={setFoto} onTirar={() => { setFoto(undefined); setImagemId(null); }} />
        <Campo rotulo="Nome">{(i) => <Input id={i} required maxLength={200} autoComplete="off" value={f.nome} onChange={(e) => muda("nome", e.target.value)} />}</Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Preço de venda">{(i) => <CampoDinheiro id={i} valor={f.precoCentavos} onValor={(v) => muda("precoCentavos", v)} />}</Campo>
          <Campo rotulo="Custo">{(i) => <CampoDinheiro id={i} valor={f.custoCentavos} onValor={(v) => muda("custoCentavos", v)} />}</Campo>
          <Campo rotulo="Vendido por">{(i) => <NativeSelect id={i} value={f.unidade} onChange={(e) => muda("unidade", e.target.value)}>{UNIDADES.map((u) => <NativeSelectOption key={u}>{u}</NativeSelectOption>)}</NativeSelect>}</Campo>
          <Campo rotulo="Avisar abaixo de">{(i) => <Input id={i} inputMode="decimal" className="text-right" value={f.minimo} onChange={(e) => muda("minimo", e.target.value)} />}</Campo>
        </div>
        {!atual && <Campo rotulo={`Quanto tem hoje (${f.unidade})`}>{(i) => <Input id={i} inputMode="decimal" className="text-right" value={f.inicial} onChange={(e) => muda("inicial", e.target.value)} />}</Campo>}
        <Campo rotulo="Categoria">{(i) => <><Input id={i} maxLength={100} list="categorias" placeholder="Ex.: Ração, Veterinário, Sementes" value={f.categoria} onChange={(e) => muda("categoria", e.target.value)} /><datalist id="categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist></>}</Campo>
        <Campo rotulo="Código">{(i) => <Input id={i} maxLength={100} value={f.codigo} onChange={(e) => muda("codigo", e.target.value)} />}</Campo>
        <Campo rotulo="Mostrar na página de pedidos" dica="Vale quando a página pública está ligada nas Configurações.">{(i) => <Switch id={i} checked={naLoja} onCheckedChange={setNaLoja} />}</Campo>
        {atual && <Campo rotulo="À venda" dica="Desligado, não aparece na tela de vender. O histórico continua.">{(i) => <Switch id={i} checked={f.ativo} onCheckedChange={(v) => muda("ativo", v)} />}</Campo>}
        <Button size="lg" disabled={gravando}>Salvar produto</Button>
      </form>
    </>
  );
}
