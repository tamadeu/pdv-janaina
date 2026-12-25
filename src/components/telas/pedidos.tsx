"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useConfiguracao } from "@/lib/configuracao";
import { db } from "@/lib/db-local";
import { pedidoNovo, totalEncomenda, totalItem, type PedidoRecebido } from "@/lib/dominio";
import { dataCurta, dataHora, dia, qtd, reais, whatsapp } from "@/lib/formato";
import { recusarPedido, salvarCliente } from "@/lib/operacoes";
import { ir } from "@/lib/rota";
import { Cabecalho, Lista, Vazio } from "../comuns";
import { abrirNoPedido } from "../repetir";

const total = (p: PedidoRecebido) => totalEncomenda({ itens: p.itens, descontoCentavos: 0 });

/** Cliente já cadastrado com o mesmo telefone, com ou sem o 9 e o código do país. */
async function clienteDoPedido(p: PedidoRecebido) {
  const fim = (t: string | null) => { const d = whatsapp(t); return d && d.slice(2, 4) + d.slice(-8); };
  const alvo = fim(p.telefone);
  return alvo ? ((await db.clientes.toArray()).find((c) => c.ativo && fim(c.telefone) === alvo) ?? null) : null;
}

export function ListaPedidos() {
  const { lojaAtiva } = useConfiguracao();
  const pedidos = useLiveQuery(async () => (await db.pedidos.toArray()).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)), []);
  const novos = pedidos?.filter(pedidoNovo) ?? [];
  const antigos = pedidos?.filter((p) => !pedidoNovo(p)).slice(0, 50) ?? [];
  const linha = (p: PedidoRecebido) => (
    <li key={p.id}>
      <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => ir({ tela: "pedido-recebido", id: p.id })}>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{p.nome}</span>
          <span className="block truncate text-muted-foreground">{pedidoNovo(p) ? dataHora(p.criadoEm) : p.recusadoEm ? "Recusado" : "Atendido"}{p.propriedade && `, ${p.propriedade}`}</span>
        </span>
        <span className="text-lg font-semibold">{reais(total(p))}</span>
      </button>
    </li>
  );
  return (
    <>
      <Cabecalho titulo="Pedidos recebidos" volta={{ tela: "vendas" }} />
      <div className="grid gap-4 px-4">
        {pedidos && !novos.length && (lojaAtiva
          ? <Vazio titulo="Nenhum pedido novo" texto="Os carrinhos enviados pela sua página de pedidos chegam aqui." />
          : <Vazio titulo="A página de pedidos está desligada" texto="Ligue nas Configurações para ter um link onde o cliente monta o próprio carrinho."><Button onClick={() => ir({ tela: "configuracoes" })}>Abrir Configurações</Button></Vazio>)}
        {novos.length > 0 && <Lista>{novos.map(linha)}</Lista>}
        {antigos.length > 0 && <section className="grid gap-2"><h2 className="text-lg font-bold">Anteriores</h2><Lista>{antigos.map(linha)}</Lista></section>}
      </div>
    </>
  );
}

export function DetalhePedido({ id }: { id: string }) {
  const [abrindo, setAbrindo] = useState(false);
  const dados = useLiveQuery(async () => {
    const pedido = await db.pedidos.get(id ?? "");
    return pedido ? { pedido, cliente: await clienteDoPedido(pedido) } : null;
  }, [id]);
  const volta = { tela: "pedidos" };
  if (!dados) return <><Cabecalho titulo="Pedido" volta={volta} />{dados === null && <p className="px-4">Este pedido não está neste celular.</p>}</>;
  const { pedido: p, cliente } = dados;
  const novo = pedidoNovo(p);
  const zap = whatsapp(p.telefone);

  async function abrir() {
    setAbrindo(true);
    try {
      const c = cliente ?? (await salvarCliente({ nome: p.nome, telefone: p.telefone, propriedade: p.propriedade, municipio: p.municipio, referencia: null, latitude: null, longitude: null, observacao: null, ativo: true }));
      abrirNoPedido({
        itens: p.itens.map(({ produtoId, quantidade, precoCentavos }) => ({ produtoId, quantidade, precoCentavos })),
        clienteId: c.id, pedidoId: p.id, observacao: p.observacao,
        dataEntrega: p.desejadaPara && p.desejadaPara >= dia() ? p.desejadaPara : null,
      });
      if (!cliente) toast.success(`${p.nome} entrou nos seus clientes.`);
    } catch (e) {
      console.error(e);
      toast.error("Não foi possível abrir o pedido. Tente de novo.");
      setAbrindo(false);
    }
  }

  return (
    <>
      <Cabecalho titulo="Pedido do cliente" volta={volta} />
      <div className="grid gap-4 px-4">
        {p.recusadoEm && <p className="rounded-lg bg-amarela px-4 py-3 font-medium text-amarela-tinta">Recusado em {dataHora(p.recusadoEm)}.</p>}
        {p.atendidoEm && <button className="rounded-lg bg-secondary px-4 py-3 text-left font-medium" onClick={() => ir(p.vendaId ? { tela: "venda", id: p.vendaId } : { tela: "encomenda", id: p.encomendaId ?? "" })}>Atendido em {dataHora(p.atendidoEm)}. <span className="underline underline-offset-4">{p.vendaId ? "Ver venda" : "Ver encomenda"}</span></button>}
        <article className="picote grid gap-4 bg-card px-4 pb-5">
          <header>
            <h2 className="text-2xl font-bold">{p.nome}</h2>
            <p>{[p.propriedade, p.municipio].filter(Boolean).join(", ")}</p>
            <p>{p.telefone}</p>
            <p className="text-muted-foreground">Enviado em {dataHora(p.criadoEm)}</p>
          </header>
          {p.desejadaPara && <p className="rounded-md bg-secondary px-3 py-2">Quer para <span className="font-semibold">{dataCurta(p.desejadaPara)}</span></p>}
          <ul className="divide-y border-y">
            {p.itens.map((i) => (
              <li key={i.produtoId} className="flex items-baseline justify-between gap-3 py-2">
                <span><span className="block font-medium">{i.nome}</span><span className="text-muted-foreground">{qtd(i.quantidade, i.unidade)} a {reais(i.precoCentavos)}</span></span>
                <span className="font-semibold">{reais(totalItem(i.precoCentavos, i.quantidade))}</span>
              </li>
            ))}
          </ul>
          <p className="flex items-baseline justify-between"><span className="text-lg font-semibold">Total</span><span className="font-placa text-4xl font-bold">{reais(total(p))}</span></p>
          {p.observacao && <p className="whitespace-pre-line">{p.observacao}</p>}
        </article>
        {novo && (
          <>
            <p>{cliente ? <>O telefone é de <span className="font-semibold">{cliente.nome}</span>, que já está nos seus clientes.</> : "Ainda não é cliente. Ao abrir, o cadastro é criado com estes dados."}</p>
            <Button size="lg" disabled={abrindo} onClick={abrir}>Abrir para vender ou encomendar</Button>
          </>
        )}
        {zap && <Button size="lg" variant="outline" asChild><a href={`https://wa.me/${zap}?text=${encodeURIComponent(`Olá, ${p.nome.split(" ")[0]}! Recebi seu pedido de ${reais(total(p))}.`)}`} target="_blank" rel="noreferrer"><MessageCircle /> Falar com o cliente</a></Button>}
        {novo && (
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" className="text-destructive">Recusar pedido</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Recusar o pedido de {p.nome}?</AlertDialogTitle>
                <AlertDialogDescription className="text-base">O cliente não recebe aviso automático. Se quiser, fale com ele pelo WhatsApp.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Manter</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={async () => { await recusarPedido(id); toast.success("Pedido recusado."); }}>Recusar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </>
  );
}
