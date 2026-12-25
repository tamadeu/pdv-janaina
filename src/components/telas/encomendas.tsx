"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircle, Navigation, PackageCheck, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { quando } from "@/lib/compromissos";
import { db } from "@/lib/db-local";
import { aberta, listaDeCarga, saldoPorProduto, totalEncomenda, totalItem, type Encomenda } from "@/lib/dominio";
import { dataCurta, dia, diaMais, qtd, reais, whatsapp } from "@/lib/formato";
import { mudarEncomenda } from "@/lib/operacoes";
import { abrirGaveta, fecharGaveta, ir } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { Cabecalho, Campo, ESTILO_FORMA, Gaveta, Lista, Vazio } from "../comuns";
import { abrirNoPedido } from "../repetir";

const levarParaPedido = (e: Encomenda) =>
  abrirNoPedido({
    itens: e.itens.map(({ produtoId, quantidade, precoCentavos }) => ({ produtoId, quantidade, precoCentavos })),
    clienteId: e.clienteId, descontoCentavos: e.descontoCentavos, encomendaId: e.id, observacao: e.observacao,
  });

const ATE = { hoje: "Até hoje", amanha: "Até amanhã", semana: "7 dias", tudo: "Todas" };
type Ate = keyof typeof ATE;

export function ListaEncomendas() {
  const [visao, setVisao] = useState("entregas");
  const [ate, setAte] = useState<Ate>("tudo");
  const hoje = dia();
  const dados = useLiveQuery(async () => ({
    abertas: (await db.encomendas.toArray()).filter(aberta).sort((a, b) => a.dataEntrega.localeCompare(b.dataEntrega) || a.criadoEm.localeCompare(b.criadoEm)),
    clientes: new Map((await db.clientes.toArray()).map((c) => [c.id, c])),
    saldo: saldoPorProduto(await db.movimentos.toArray()),
  }), []);
  const limite = { hoje, amanha: diaMais(1), semana: diaMais(7), tudo: undefined }[ate];
  const abertas = dados?.abertas.filter((e) => !limite || e.dataEntrega <= limite) ?? [];
  const dias = Map.groupBy(abertas, (e) => e.dataEntrega);
  const carga = listaDeCarga(abertas);

  return (
    <>
      <Cabecalho titulo="Encomendas" volta={{ tela: "vendas" }} />
      <div className="grid gap-4 px-4">
        {dados?.abertas.length === 0 && (
          <Vazio titulo="Nenhuma encomenda" texto="Monte um pedido, escolha o cliente e toque em Guardar como encomenda. Ele fica aqui até o dia da entrega."><Button onClick={() => ir({})}>Montar pedido</Button></Vazio>
        )}
        {!!dados?.abertas.length && (
          <>
            <ToggleGroup type="single" spacing={2} variant="outline" value={visao} onValueChange={(v) => v && setVisao(v)} className="grid w-full grid-cols-2" aria-label="Ver">
              <ToggleGroupItem value="entregas" className={ESTILO_FORMA}>Entregas</ToggleGroupItem>
              <ToggleGroupItem value="carga" className={ESTILO_FORMA}>O que carregar</ToggleGroupItem>
            </ToggleGroup>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
              {(Object.keys(ATE) as Ate[]).map((a) => <Button key={a} size="sm" variant={a === ate ? "default" : "secondary"} aria-pressed={a === ate} onClick={() => setAte(a)}>{ATE[a]}</Button>)}
            </div>
            {abertas.length === 0 && <p className="py-4 text-muted-foreground">Nenhuma entrega nesse período.</p>}
            {visao === "carga" && carga.length > 0 && (
              <Lista>
                {carga.map((c) => {
                  const tem = dados.saldo.get(c.produtoId) ?? 0;
                  const falta = c.quantidade - Math.max(0, tem);
                  return (
                    <li key={c.produtoId} className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="min-w-0">
                        <span className="block leading-snug font-semibold">{c.nome}</span>
                        <span className={cn("block text-muted-foreground", falta > 0 && "font-semibold text-destructive")}>{falta > 0 ? `Tem ${qtd(Math.max(0, tem), c.unidade)}, falta ${qtd(falta, c.unidade)}` : `Tem ${qtd(tem, c.unidade)} em estoque`}</span>
                      </span>
                      <span className="font-placa text-2xl font-bold whitespace-nowrap">{qtd(c.quantidade, c.unidade)}</span>
                    </li>
                  );
                })}
              </Lista>
            )}
            {visao === "entregas" && [...dias].map(([data, encomendas]) => (
              <section key={data} className="grid gap-2">
                <h2 className={cn("text-lg font-bold first-letter:uppercase", data < hoje && "text-destructive")}>{data < hoje ? `Atrasada, era para ${quando(data, hoje)}` : quando(data, hoje)}</h2>
                <Lista>
                  {encomendas.map((e) => {
                    const cliente = dados.clientes.get(e.clienteId);
                    return (
                      <li key={e.id}>
                        <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => ir({ tela: "encomenda", id: e.id })}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{cliente?.nome ?? "Cliente"}</span>
                            <span className="block truncate text-muted-foreground">{[cliente?.propriedade, cliente?.municipio].filter(Boolean).join(", ") || e.itens.map((i) => i.nome).join(", ")}</span>
                          </span>
                          <span className="text-lg font-semibold">{reais(totalEncomenda(e))}</span>
                        </button>
                      </li>
                    );
                  })}
                </Lista>
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}

export function DetalheEncomenda({ id }: { id: string }) {
  const dados = useLiveQuery(async () => {
    const e = await db.encomendas.get(id ?? "");
    return e ? { e, cliente: await db.clientes.get(e.clienteId) } : null;
  }, [id]);
  const volta = { tela: "encomendas" };
  if (!dados) return <><Cabecalho titulo="Encomenda" volta={volta} />{dados === null && <p className="px-4">Esta encomenda não está neste celular.</p>}</>;
  const { e, cliente } = dados;
  const hoje = dia();
  const zap = whatsapp(cliente?.telefone ?? null);
  const dataPorExtenso = e.dataEntrega === hoje || e.dataEntrega === diaMais(1) ? `${quando(e.dataEntrega, hoje)}, ${dataCurta(e.dataEntrega)}` : dataCurta(e.dataEntrega);
  const mensagem = [
    `Olá, ${cliente?.nome.split(" ")[0]}! Sua encomenda está marcada para ${dataPorExtenso}:`, "",
    ...e.itens.map((i) => `${qtd(i.quantidade, i.unidade)} ${i.nome}: ${reais(totalItem(i.precoCentavos, i.quantidade))}`),
    ...(e.descontoCentavos ? [`Desconto: ${reais(e.descontoCentavos)}`] : []),
    "", `*Total: ${reais(totalEncomenda(e))}*`, "", "Posso confirmar a entrega?",
  ].join("\n");

  return (
    <>
      <Cabecalho titulo="Encomenda" volta={volta} />
      <div className="grid gap-4 px-4">
        {e.canceladaEm && <p className="rounded-lg bg-amarela px-4 py-3 font-medium text-amarela-tinta">Encomenda cancelada.</p>}
        {e.entregueEm && <button className="rounded-lg bg-secondary px-4 py-3 text-left font-medium" onClick={() => e.vendaId && ir({ tela: "venda", id: e.vendaId })}>Entregue em {dataCurta(dia(new Date(e.entregueEm)))}. <span className="underline underline-offset-4">Ver venda</span></button>}
        <article className="picote grid gap-4 bg-card px-4 pb-5">
          <header>
            <h2 className="text-2xl font-bold">{cliente?.nome ?? "Cliente"}</h2>
            <p>{[cliente?.propriedade, cliente?.municipio].filter(Boolean).join(", ")}</p>
            {cliente?.referencia && <p className="text-muted-foreground">{cliente.referencia}</p>}
          </header>
          <div className="flex items-center justify-between rounded-md bg-secondary py-1 pr-1 pl-3">
            <span>Entregar <span className={cn("font-semibold", aberta(e) && e.dataEntrega < hoje && "text-destructive")}>{quando(e.dataEntrega, hoje)}</span></span>
            {aberta(e) && <Button size="sm" variant="ghost" className="h-11" onClick={() => abrirGaveta("data")}>Mudar data</Button>}
          </div>
          <ul className="divide-y border-y">
            {e.itens.map((i) => (
              <li key={i.produtoId} className="flex items-baseline justify-between gap-3 py-2">
                <span><span className="block font-medium">{i.nome}</span><span className="text-muted-foreground">{qtd(i.quantidade, i.unidade)} a {reais(i.precoCentavos)}</span></span>
                <span className="font-semibold">{reais(totalItem(i.precoCentavos, i.quantidade))}</span>
              </li>
            ))}
          </ul>
          {e.descontoCentavos > 0 && <p className="flex justify-between"><span>Desconto</span><span>− {reais(e.descontoCentavos)}</span></p>}
          <p className="flex items-baseline justify-between"><span className="text-lg font-semibold">Total</span><span className="font-placa text-4xl font-bold">{reais(totalEncomenda(e))}</span></p>
          {e.observacao && <p className="whitespace-pre-line">{e.observacao}</p>}
        </article>
        {aberta(e) && (
          <>
            <Button size="lg" onClick={() => levarParaPedido(e)}><PackageCheck /> Entregar</Button>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => levarParaPedido(e)}><Pencil /> Mudar itens</Button>
              {zap && <Button variant="secondary" className="flex-1" asChild><a href={`https://wa.me/${zap}?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer"><MessageCircle /> Confirmar</a></Button>}
              {cliente && cliente.latitude !== null && cliente.longitude !== null && <Button variant="secondary" className="flex-1" asChild><a href={`https://www.google.com/maps/dir/?api=1&destination=${cliente.latitude},${cliente.longitude}`} target="_blank" rel="noreferrer"><Navigation /> Como chegar</a></Button>}
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="ghost" className="text-destructive">Cancelar encomenda</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Cancelar esta encomenda?</AlertDialogTitle>
                  <AlertDialogDescription className="text-base">Ela sai da lista de entregas e do que carregar. O estoque não muda.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Manter</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={async () => { await mudarEncomenda(id, { canceladaEm: new Date().toISOString() }); toast.success("Encomenda cancelada."); }}>Cancelar encomenda</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>
      <Gaveta nome="data" titulo="Mudar data da entrega"><MudarData e={e} /></Gaveta>
    </>
  );
}

function MudarData({ e }: { e: Encomenda }) {
  const [data, setData] = useState(e.dataEntrega);
  return (
    <form className="grid gap-4" onSubmit={async (ev) => { ev.preventDefault(); await mudarEncomenda(e.id, { dataEntrega: data }); toast.success(`Entrega marcada para ${dataCurta(data)}.`); fecharGaveta(); }}>
      <Campo rotulo="Entregar em">{(id) => <Input id={id} type="date" required value={data} onChange={(ev) => setData(ev.target.value)} />}</Campo>
      <Button size="lg" disabled={!data}>Salvar data</Button>
    </form>
  );
}
