"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CalendarClock, ChevronRight, Minus, Plus, QrCode, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { limparCarrinho, mudarCarrinho, mudarItem, useCarrinho } from "@/lib/carrinho";
import { useConfiguracao } from "@/lib/configuracao";
import { db } from "@/lib/db-local";
import { contaDoCliente, faltaEntregar, fecharConta, montarParcelas, nomeForma, totalItem, type AjusteParcela, type Forma, type Produto } from "@/lib/dominio";
import { combina, dataCurta, dia, diaMais, lerQuantidade, qtd, reais, textoQuantidade } from "@/lib/formato";
import { registrarVenda, salvarEncomenda } from "@/lib/operacoes";
import { codigoPix } from "@/lib/pix";
import { abrirGaveta, fecharGaveta, ir, useRota } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { QrPix } from "../qr-pix";
import { Busca, Cabecalho, Campo, CampoDinheiro, ESTILO_FORMA, Gaveta, Lista, Vazio } from "../comuns";

const PRAZOS = [15, 30, 60, 90];

export function Pedido() {
  const carrinho = useCarrinho();
  const rota = useRota();
  const [recebido, setRecebido] = useState<Record<Forma, number>>({});
  const configuracao = useConfiguracao();
  const { formas, prazoFiadoDias } = configuracao;
  // Só identifica o Pix no extrato do banco; o número que vale é dado ao gravar.
  const proximoNumero = useLiveQuery(async () => ((await db.vendas.orderBy("numero").last())?.numero ?? 0) + 1, []);
  const [vencimentoEscolhido, setVencimento] = useState<string>();
  const vencimento = vencimentoEscolhido ?? (prazoFiadoDias ? diaMais(prazoFiadoDias) : "");
  const [chequePara, setChequePara] = useState(() => dia());
  const [vezes, setVezes] = useState(1);
  const [ajustes, setAjustes] = useState<Record<number, AjusteParcela>>({});
  const [observacao, setObservacao] = useState(carrinho.observacao ?? "");
  const [manterFalta, setManterFalta] = useState(true);
  const [gravando, setGravando] = useState(false);
  const produtos = useLiveQuery(async () => new Map((await db.produtos.toArray()).map((p) => [p.id, p])), []);
  const cliente = useLiveQuery(async () => {
    if (!carrinho.clienteId) return null;
    const c = await db.clientes.get(carrinho.clienteId);
    if (!c) return null;
    const vendas = await db.vendas.where("clienteId").equals(c.id).toArray();
    const pagamentos = await db.pagamentos.where("clienteId").equals(c.id).toArray();
    return { ...c, conta: contaDoCliente(vendas, pagamentos, dia()) };
  }, [carrinho.clienteId]);

  const encomenda = useLiveQuery(async () => (carrinho.encomendaId ? ((await db.encomendas.get(carrinho.encomendaId)) ?? null) : null), [carrinho.encomendaId]);

  if (!produtos) return <Cabecalho titulo="Pedido" volta={{}} />;
  if (!carrinho.itens.length)
    return (
      <>
        <Cabecalho titulo="Pedido" volta={{}} />
        <div className="px-4"><Vazio titulo="Pedido vazio" texto="Volte para a lista e toque nos produtos que o cliente vai levar." /></div>
      </>
    );

  const subtotal = carrinho.itens.reduce((s, i) => s + totalItem(i.precoCentavos, i.quantidade), 0);
  const total = Math.max(0, subtotal - carrinho.descontoCentavos);
  const conta = fecharConta(total, recebido);
  const pix = conta.ok && proximoNumero ? codigoPix(configuracao, recebido.pix ?? 0, proximoNumero) : null;
  const plano = conta.ok && conta.fiado > 0 && vezes > 1 ? montarParcelas(conta.fiado, vezes, vencimento || diaMais(30), ajustes) : null;
  const planoErrado = !!plano && (plano.diferenca !== 0 || plano.parcelas.some((p) => p.valorCentavos <= 0));
  const temCheque = (recebido.cheque ?? 0) > 0;
  const precisaCliente = conta.ok && !cliente && (conta.fiado > 0 || (temCheque && !!chequePara));
  const falta = encomenda ? faltaEntregar(encomenda.itens, carrinho.itens) : [];
  const editando = rota.g === "item" ? carrinho.itens.find((i) => i.produtoId === rota.produto) : undefined;
  const produtoEditado = editando && produtos.get(editando.produtoId);

  // Mudar a primeira data refaz as outras.
  function mudarVencimento(d: string) {
    setVencimento(d);
    setAjustes((a) => Object.fromEntries(Object.entries(a).map(([i, x]) => [i, { valorCentavos: x.valorCentavos }])));
  }
  const ajustar = (i: number, mudanca: AjusteParcela) => setAjustes((a) => ({ ...a, [i]: { ...a[i], ...mudanca } }));

  function alternar(f: Forma) {
    setRecebido((r) => {
      if (f in r) return Object.fromEntries(Object.entries(r).filter(([k]) => k !== f));
      const soma = Object.values(r).reduce((s, v) => s + v, 0);
      return { ...r, [f]: Math.max(0, total - soma) };
    });
  }

  async function finalizar() {
    if (precisaCliente) return abrirGaveta("cliente");
    setGravando(true);
    try {
      const venda = await registrarVenda({ ...carrinho, encomenda: carrinho.encomendaId ? { id: carrinho.encomendaId, manterFalta } : null, recebido, chequePara: temCheque ? chequePara || null : null, parcelas: plano?.parcelas ?? null, vencimento: vencimento || null, observacao: observacao.trim() || null });
      ir({ tela: "venda", id: venda.id, nova: "1" }, { trocar: true });
      limparCarrinho();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gravar a venda.");
      setGravando(false);
    }
  }

  async function encomendar(dataEntrega: string) {
    const nova = await salvarEncomenda(
      { itens: carrinho.itens, clienteId: carrinho.clienteId!, descontoCentavos: carrinho.descontoCentavos, dataEntrega, observacao: observacao.trim() || null },
      carrinho.encomendaId,
      carrinho.pedidoId,
    );
    toast.success(`Encomenda guardada para ${dataCurta(dataEntrega)}.`);
    ir({ tela: "encomenda", id: nova.id }, { trocar: true });
    limparCarrinho();
  }

  return (
    <>
      <Cabecalho titulo={encomenda ? "Entrega" : "Pedido"} volta={{}} />
      <div className="grid gap-4 px-4">
        {carrinho.pedidoId && <p className="rounded-lg bg-secondary px-4 py-3">Pedido enviado pelo cliente. Finalize a venda ou guarde como encomenda para dar como atendido.</p>}
        {encomenda && <p className="rounded-lg bg-secondary px-4 py-3">Encomenda para {dataCurta(encomenda.dataEntrega)}. Ajuste o que mudou e finalize para entregar.</p>}
        <button onClick={() => abrirGaveta("cliente")} className="flex min-h-16 items-center gap-3 rounded-lg bg-card px-4 py-2 text-left">
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-semibold">{cliente?.nome ?? "Escolher cliente"}</span>
            {cliente ? (
              <span className={cn("block text-muted-foreground", cliente.conta.vencido > 0 && "font-medium text-rosa-tinta")}>
                {cliente.conta.vencido > 0 ? `${reais(cliente.conta.vencido)} vencidos` : cliente.conta.saldo > 0 ? `Já deve ${reais(cliente.conta.saldo)}` : (cliente.propriedade ?? "Sem dívida")}
              </span>
            ) : (
              <span className="block text-muted-foreground">Só é obrigatório para fiado e cheque</span>
            )}
          </span>
          <ChevronRight className="text-muted-foreground" aria-hidden />
        </button>

        <Lista>
          {carrinho.itens.map((i) => {
            const p = produtos.get(i.produtoId);
            return (
              <li key={i.produtoId}>
                <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => abrirGaveta("item", { produto: i.produtoId })}>
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug font-semibold">{p?.nome ?? "Produto removido"}</span>
                    <span className="block text-muted-foreground">{qtd(i.quantidade, p?.unidade)} a {reais(i.precoCentavos)}</span>
                  </span>
                  <span className="text-lg font-semibold">{reais(totalItem(i.precoCentavos, i.quantidade))}</span>
                </button>
              </li>
            );
          })}
        </Lista>

        <section className="picote grid gap-1 bg-card px-4 pb-4">
          <button className="flex min-h-11 items-center justify-between" onClick={() => abrirGaveta("desconto")}>
            <span className="font-medium text-primary underline underline-offset-4">{carrinho.descontoCentavos ? "Desconto" : "Dar desconto"}</span>
            {carrinho.descontoCentavos > 0 && <span>− {reais(carrinho.descontoCentavos)}</span>}
          </button>
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-semibold">Total</span>
            <output className="font-placa text-4xl font-bold">{reais(total)}</output>
          </div>
        </section>

        <section className="grid gap-3">
          <h2 className="text-xl font-bold">Recebido agora</h2>
          <div className="flex flex-wrap gap-2">
            {formas.map((f) => (
              <Button key={f} variant="outline" data-state={f in recebido ? "on" : "off"} aria-pressed={f in recebido} className={cn(ESTILO_FORMA, "hover:bg-card data-[state=on]:hover:bg-primary")} onClick={() => alternar(f)}>
                {nomeForma(f)}
              </Button>
            ))}
          </div>
          {Object.keys(recebido).map((f) => (
            <Campo key={f} rotulo={nomeForma(f)}>
              {(id) => <CampoDinheiro id={id} valor={recebido[f] ?? 0} onValor={(v) => setRecebido((r) => ({ ...r, [f]: v }))} />}
            </Campo>
          ))}
          {temCheque && <Campo rotulo="Cheque para o dia" dica="No dia, o app lembra de depositar.">{(id) => <Input id={id} type="date" value={chequePara} onChange={(e) => setChequePara(e.target.value)} />}</Campo>}
          {pix && <Button variant="outline" className="border-input bg-card" onClick={() => abrirGaveta("pix")}><QrCode /> Mostrar QR Code de {reais(recebido.pix ?? 0)}</Button>}
          {!conta.ok && <p role="alert" className="font-medium text-destructive">Passa do total em {reais(conta.excesso)}. Só dinheiro pode ter troco.</p>}
          {conta.ok && conta.troco > 0 && <p className="text-lg font-semibold text-pago">Troco: {reais(conta.troco)}</p>}
        </section>

        {conta.ok && conta.fiado > 0 && (
          <section className="picote grid gap-3 bg-rosa px-4 pb-4 text-rosa-tinta">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-bold">Fica no fiado</h2>
              <span className="font-placa text-3xl font-bold">{reais(conta.fiado)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium">Dividir em</span>
              <span className="flex items-center gap-1">
                <Button size="icon" variant="ghost" aria-label="Menos parcelas" disabled={vezes === 1} onClick={() => { setVezes(vezes - 1); setAjustes({}); }}><Minus /></Button>
                <output className="min-w-10 text-center text-xl font-semibold">{vezes}x</output>
                <Button size="icon" variant="ghost" aria-label="Mais parcelas" disabled={vezes === 24} onClick={() => { setVezes(vezes + 1); setAjustes({}); }}><Plus /></Button>
              </span>
            </div>
            <Campo rotulo={plano ? "Primeira parcela até" : "Combinou de pagar até"}>
              {(id) => <Input id={id} type="date" min={dia()} value={plano ? plano.parcelas[0].vencimento : vencimento} onChange={(e) => mudarVencimento(e.target.value)} className="border-rosa-tinta/40 text-foreground" />}
            </Campo>
            <div className="grid grid-cols-4 gap-2">
              {PRAZOS.map((n) => (
                <Button key={n} size="sm" variant="outline" aria-pressed={vencimento === diaMais(n)} className={cn("h-11 border-rosa-tinta/40 bg-card text-rosa-tinta", vencimento === diaMais(n) && "border-rosa-tinta bg-rosa-tinta text-white")} onClick={() => mudarVencimento(diaMais(n))}>
                  {n} dias
                </Button>
              ))}
            </div>
            {plano && (
              <ol className="grid gap-2">
                {plano.parcelas.map((p, i) => (
                  <li key={i} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-2">
                    <span className="font-semibold">{i + 1}ª</span>
                    <Input type="date" aria-label={`Vencimento da ${i + 1}ª parcela`} value={p.vencimento} onChange={(e) => (i === 0 ? mudarVencimento(e.target.value) : ajustar(i, { vencimento: e.target.value }))} className="border-rosa-tinta/40 px-2 text-foreground" />
                    <CampoDinheiro aria-label={`Valor da ${i + 1}ª parcela`} valor={p.valorCentavos} onValor={(v) => ajustar(i, { valorCentavos: v })} className="border-rosa-tinta/40 text-foreground" />
                  </li>
                ))}
              </ol>
            )}
            {plano && (planoErrado
              ? <p role="alert" className="font-semibold">{plano.diferenca > 0 ? `Faltam ${reais(plano.diferenca)} nas parcelas.` : plano.diferenca < 0 ? `As parcelas passam em ${reais(-plano.diferenca)}.` : "Toda parcela precisa ter valor."}</p>
              : <p>Mude um valor e as outras parcelas se ajustam.</p>)}
          </section>
        )}

        {falta.length > 0 && (
          <section className="grid gap-3 rounded-lg bg-amarela p-4 text-amarela-tinta">
            <p><span className="font-semibold">Falta da encomenda: </span>{falta.map((i) => `${qtd(i.quantidade, i.unidade)} de ${i.nome}`).join(", ")}.</p>
            <label className="flex min-h-11 items-center justify-between gap-3 font-medium">
              Ao finalizar, deixar o que falta encomendado
              <Switch checked={manterFalta} onCheckedChange={setManterFalta} />
            </label>
          </section>
        )}

        <Campo rotulo="Observação">{(id) => <Textarea id={id} maxLength={2000} value={observacao} onChange={(e) => setObservacao(e.target.value)} />}</Campo>

        <Button size="lg" className="h-16" disabled={gravando || !conta.ok || planoErrado} onClick={finalizar}>
          {precisaCliente ? (conta.ok && conta.fiado > 0 ? "Escolher cliente do fiado" : "Escolher cliente do cheque") : "Finalizar venda"}
        </Button>
        <Button variant="secondary" onClick={() => abrirGaveta(cliente ? "encomenda" : "cliente")}><CalendarClock /> {encomenda ? "Salvar encomenda sem entregar" : cliente ? "Guardar como encomenda" : "Escolher cliente da encomenda"}</Button>
        <Button variant="ghost" className="text-destructive" onClick={() => {
          const guardado = carrinho;
          limparCarrinho();
          toast(guardado.pedidoId ? "O pedido do cliente continua em Pedidos recebidos." : guardado.encomendaId ? "A encomenda continua guardada, sem as mudanças." : "Pedido descartado.", { action: { label: "Desfazer", onClick: () => mudarCarrinho(() => guardado) } });
        }}>Descartar pedido</Button>
      </div>

      <Gaveta nome="encomenda" titulo="Guardar encomenda" descricao={cliente ? `Para ${cliente.nome}` : undefined}>
        <DataDaEncomenda inicial={encomenda?.dataEntrega ?? carrinho.dataEntrega ?? undefined} temRecebido={Object.values(recebido).some((v) => v > 0)} onSalvar={encomendar} />
      </Gaveta>
      <Gaveta nome="cliente" titulo="Cliente do pedido"><EscolherCliente temCliente={!!cliente} /></Gaveta>
      {pix && <Gaveta nome="pix" titulo={`Pix de ${reais(recebido.pix ?? 0)}`} descricao="Confira no seu banco se caiu antes de finalizar a venda."><QrPix codigo={pix} /></Gaveta>}
      <Gaveta nome="desconto" titulo="Desconto" descricao={`Sobre ${reais(subtotal)}`}><Desconto subtotal={subtotal} /></Gaveta>
      <Gaveta nome="item" titulo={produtoEditado?.nome ?? "Item"}>
        {editando && produtoEditado && <EditarItem item={editando} produto={produtoEditado} />}
      </Gaveta>
    </>
  );
}

function EditarItem({ item, produto }: { item: { quantidade: number; precoCentavos: number }; produto: Produto }) {
  const [quantidade, setQuantidade] = useState(textoQuantidade(item.quantidade));
  const [preco, setPreco] = useState(item.precoCentavos);
  const lida = lerQuantidade(quantidade);
  const valida = lida !== null && lida > 0;
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (valida) { mudarItem(produto.id, { quantidade: lida, precoCentavos: preco }); fecharGaveta(); } }}>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo={`Quantidade (${produto.unidade})`}>{(id) => <Input id={id} inputMode="decimal" className="text-right font-semibold" value={quantidade} aria-invalid={!valida} onFocus={(e) => e.target.select()} onChange={(e) => setQuantidade(e.target.value)} />}</Campo>
        <Campo rotulo="Preço nesta venda">{(id) => <CampoDinheiro id={id} valor={preco} onValor={setPreco} />}</Campo>
      </div>
      {preco < produto.custoCentavos && <p className="font-medium text-destructive">Abaixo do custo, que é {reais(produto.custoCentavos)}.</p>}
      <Button size="lg" disabled={!valida}>Salvar{valida && ` (${reais(totalItem(preco, lida))})`}</Button>
      <Button type="button" variant="ghost" className="text-destructive" onClick={() => { fecharGaveta(); mudarItem(produto.id, { quantidade: 0 }); }}><Trash2 /> Tirar do pedido</Button>
    </form>
  );
}

function Desconto({ subtotal }: { subtotal: number }) {
  const [valor, setValor] = useState(useCarrinho().descontoCentavos);
  const demais = valor > subtotal;
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!demais) { mudarCarrinho((c) => ({ ...c, descontoCentavos: valor })); fecharGaveta(); } }}>
      <Campo rotulo="Valor do desconto">{(id) => <CampoDinheiro id={id} valor={valor} onValor={setValor} aria-invalid={demais} />}</Campo>
      <div className="grid grid-cols-3 gap-2">
        {[3, 5, 10].map((p) => <Button key={p} type="button" variant="secondary" onClick={() => setValor(Math.round((subtotal * p) / 100))}>{p}%</Button>)}
      </div>
      {demais && <p role="alert" className="font-medium text-destructive">O desconto é maior que a venda.</p>}
      <Button size="lg" disabled={demais}>Aplicar desconto</Button>
    </form>
  );
}

function EscolherCliente({ temCliente }: { temCliente: boolean }) {
  const [busca, setBusca] = useState("");
  const clientes = useLiveQuery(async () => (await db.clientes.toArray()).filter((c) => c.ativo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), []);
  const escolher = (clienteId: string | null) => { mudarCarrinho((c) => ({ ...c, clienteId })); fecharGaveta(); };
  return (
    <div className="grid min-h-[60dvh] content-start gap-3">
      <Busca valor={busca} onValor={setBusca} dica="Buscar por nome ou fazenda" />
      <Button variant="secondary" onClick={() => ir({ tela: "cliente-form", para: "pedido" }, { trocar: true })}><UserPlus /> Cadastrar cliente</Button>
      {temCliente && <Button variant="ghost" onClick={() => escolher(null)}>Vender sem cliente</Button>}
      <ul className="divide-y">
        {clientes?.filter((c) => combina(busca, c.nome, c.propriedade, c.municipio)).map((c) => (
          <li key={c.id}>
            <button className="min-h-14 w-full py-2 text-left" onClick={() => escolher(c.id)}>
              <span className="block font-semibold">{c.nome}</span>
              <span className="block text-muted-foreground">{[c.propriedade, c.municipio].filter(Boolean).join(", ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DataDaEncomenda({ inicial, temRecebido, onSalvar }: { inicial?: string; temRecebido: boolean; onSalvar: (data: string) => Promise<void> }) {
  const [data, setData] = useState(inicial ?? diaMais(1));
  const [gravando, setGravando] = useState(false);
  return (
    <form className="grid gap-4" onSubmit={async (e) => {
      e.preventDefault();
      setGravando(true);
      try {
        await onSalvar(data);
      } catch (erro) {
        toast.error(erro instanceof Error ? erro.message : "Não foi possível guardar.");
        setGravando(false);
      }
    }}>
      <Campo rotulo="Entregar em" dica="O estoque só baixa na entrega.">{(id) => <Input id={id} type="date" required value={data} onChange={(e) => setData(e.target.value)} />}</Campo>
      {temRecebido && <p className="rounded-lg bg-amarela px-4 py-3 text-amarela-tinta">O valor em &ldquo;Recebido agora&rdquo; não vai junto. Se ele pagou um sinal, registre em Receber, na conta do cliente.</p>}
      <Button size="lg" disabled={!data || gravando}>Guardar encomenda</Button>
    </form>
  );
}
