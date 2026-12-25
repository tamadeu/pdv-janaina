"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Copy, FileText, MessageCircle, QrCode, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useConfiguracao } from "@/lib/configuracao";
import { db } from "@/lib/db-local";
import { contaDoCliente, FORMAS, type Venda } from "@/lib/dominio";
import { combina, dataCurta, dataHora, dia, hora, qtd, reais, whatsapp } from "@/lib/formato";
import { cancelarVenda } from "@/lib/operacoes";
import { codigoPix, matrizQr } from "@/lib/pix";
import { abatidoPorAvulsos, mandarRecibo, textoDoRecibo, type Recibo } from "@/lib/recibo";
import { abrirGaveta, ir, type Rota } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { Busca, Cabecalho, Gaveta, Lista, Vazio } from "../comuns";

const PAGINA = 60;

export function ListaVendas() {
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(PAGINA);
  const dados = useLiveQuery(async () => ({
    vendas: await db.vendas.orderBy("criadoEm").reverse().toArray(),
    clientes: new Map((await db.clientes.toArray()).map((c) => [c.id, c])),
  }), []);
  if (!dados) return <Cabecalho titulo="Vendas" />;
  const nome = (v: Venda) => (v.clienteId && dados.clientes.get(v.clienteId)?.nome) || "Sem cliente";
  const achadas = dados.vendas.filter((v) => combina(busca, String(v.numero), nome(v), (v.clienteId && dados.clientes.get(v.clienteId)?.propriedade) || null));
  const dias = Map.groupBy(achadas.slice(0, limite), (v) => dia(new Date(v.criadoEm)));

  return (
    <>
      <Cabecalho titulo="Vendas" />
      <div className="grid gap-4 px-4">
        {dados.vendas.length === 0 ? (
          <Vazio titulo="Nenhuma venda ainda" texto="Cada venda finalizada fica guardada aqui, com o recibo para mandar ao cliente."><Button onClick={() => ir({})}>Fazer uma venda</Button></Vazio>
        ) : (
          <Busca valor={busca} onValor={setBusca} dica="Buscar por cliente ou número" />
        )}
        {[...dias].map(([d, vendas]) => (
          <section key={d} className="grid gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-bold">{d === dia() ? "Hoje" : dataCurta(d)}</h2>
              {achadas.length <= limite && <span className="font-semibold">{reais(vendas.reduce((s, v) => s + (v.canceladaEm ? 0 : v.totalCentavos), 0))}</span>}
            </div>
            <Lista>
              {vendas.map((v) => (
                <li key={v.id}>
                  <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => ir({ tela: "venda", id: v.id })}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{nome(v)}</span>
                      <span className="block text-muted-foreground">Nº {v.numero}, {hora(v.criadoEm)}</span>
                    </span>
                    <span className={cn("text-right text-lg font-semibold", v.canceladaEm && "text-muted-foreground line-through")}>{reais(v.totalCentavos)}</span>
                  </button>
                </li>
              ))}
            </Lista>
          </section>
        ))}
        {achadas.length > limite && <Button variant="secondary" onClick={() => setLimite(limite + PAGINA)}>Mostrar mais antigas</Button>}
      </div>
    </>
  );
}

export function DetalheVenda({ id, nova }: { id: string; nova: boolean }) {
  const configuracao = useConfiguracao();
  const recibo = useLiveQuery(async (): Promise<Recibo | null> => {
    const venda = await db.vendas.get(id ?? "");
    if (!venda) return null;
    const itens = await db.itens.where("vendaId").equals(id).toArray();
    const pagamentos = (await db.pagamentos.where("vendaId").equals(id).toArray()).filter((p) => !p.canceladoEm);
    const cliente = venda.clienteId ? ((await db.clientes.get(venda.clienteId)) ?? null) : null;
    let fiado = 0;
    if (cliente) {
      const conta = contaDoCliente(
        await db.vendas.where("clienteId").equals(cliente.id).toArray(),
        await db.pagamentos.where("clienteId").equals(cliente.id).toArray(), dia());
      fiado = conta.abertas.find((a) => a.venda.id === id)?.aberto ?? 0;
    }
    return { venda, itens: itens.sort((a, b) => a.nome.localeCompare(b.nome)), pagamentos, cliente, fiado };
  }, [id]);
  const volta: Rota = nova ? {} : { tela: "vendas" };
  if (!recibo) return <><Cabecalho titulo="Venda" volta={volta} />{recibo === null && <p className="px-4">Esta venda não está neste celular.</p>}</>;
  const { venda, itens, pagamentos, cliente, fiado } = recibo;
  const pix = codigoPix(configuracao, fiado, venda.numero);
  const outrosPagamentos = abatidoPorAvulsos(recibo);

  return (
    <>
      <Cabecalho titulo={nova ? "Venda gravada" : `Venda nº ${venda.numero}`} volta={volta} />
      <div className="grid gap-4 px-4">
        {venda.canceladaEm && <p className="rounded-lg bg-amarela px-4 py-3 font-medium text-amarela-tinta">Cancelada em {dataHora(venda.canceladaEm)}. Os itens voltaram ao estoque.</p>}
        <article className="picote grid gap-4 bg-card px-4 pb-5">
          <header className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">{cliente?.nome ?? "Sem cliente"}</h2>
              {cliente?.propriedade && <p>{cliente.propriedade}</p>}
              <p className="text-muted-foreground">{dataHora(venda.criadoEm)}</p>
            </div>
            <span className="font-placa text-xl font-bold whitespace-nowrap text-destructive">Nº {venda.numero}</span>
          </header>
          <ul className="divide-y border-y">
            {itens.map((i) => (
              <li key={i.id} className="flex items-baseline justify-between gap-3 py-2">
                <span><span className="block font-medium">{i.nome}</span><span className="text-muted-foreground">{qtd(i.quantidade, i.unidade)} a {reais(i.precoCentavos)}</span></span>
                <span className="font-semibold">{reais(i.totalCentavos)}</span>
              </li>
            ))}
          </ul>
          <dl className="grid gap-1">
            {venda.descontoCentavos > 0 && <Linha nome="Desconto" valor={`− ${reais(venda.descontoCentavos)}`} />}
            <div className="flex items-baseline justify-between"><dt className="text-lg font-semibold">Total</dt><dd className="font-placa text-4xl font-bold">{reais(venda.totalCentavos)}</dd></div>
            {pagamentos.map((p) => <Linha key={p.id} nome={FORMAS[p.forma]} valor={reais(p.valorCentavos)} />)}
            {!venda.canceladaEm && outrosPagamentos > 0 && <Linha nome="Outros pagamentos" valor={reais(outrosPagamentos)} />}
          </dl>
          {venda.observacao && <p className="whitespace-pre-line">{venda.observacao}</p>}
        </article>
        {fiado > 0 && cliente && (
          <button className="picote flex items-end justify-between bg-rosa px-4 pb-4 text-left text-rosa-tinta" onClick={() => ir({ tela: "cliente", id: cliente.id })}>
            <span><span className="block text-lg font-bold">Falta receber</span>{venda.vencimento && <span>até {dataCurta(venda.vencimento)}</span>}</span>
            <span className="font-placa text-3xl font-bold">{reais(fiado)}</span>
          </button>
        )}
        {pix && <Button size="lg" variant="outline" onClick={() => abrirGaveta("pix")}><QrCode /> Mostrar QR Code do Pix</Button>}
        {nova && <Button size="lg" onClick={() => ir({}, { trocar: true })}>Nova venda</Button>}
        {!venda.canceladaEm && <MandarRecibo recibo={recibo} destaque={!nova} />}
        {!venda.canceladaEm && (
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" className="text-destructive">Cancelar venda</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancelar a venda nº {venda.numero}?</AlertDialogTitle>
                <AlertDialogDescription className="text-base">Os itens voltam ao estoque, a dívida some da conta do cliente e o que foi pago nesta venda é anulado. Não dá para desfazer.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Manter venda</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={async () => { await cancelarVenda(id); toast.success("Venda cancelada."); }}>Cancelar venda</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {pix && <Gaveta nome="pix" titulo={`Pix de ${reais(fiado)}`} descricao="Confira no seu banco se caiu e registre em Receber, na conta do cliente."><QrPix codigo={pix} /></Gaveta>}
    </>
  );
}

const Linha = ({ nome, valor }: { nome: string; valor: string }) => (
  <div className="flex justify-between"><dt>{nome}</dt><dd>{valor}</dd></div>
);

function MandarRecibo({ recibo, destaque }: { recibo: Recibo; destaque: boolean }) {
  const configuracao = useConfiguracao();
  const [gerando, setGerando] = useState(false);
  async function mandar(formato: "jpg" | "pdf") {
    setGerando(true);
    try {
      if ((await mandarRecibo(recibo, configuracao, formato)) === "baixado") toast.success("Recibo salvo nos downloads.");
    } catch (e) {
      console.error(e);
      toast.error("Não foi possível gerar o recibo. Tente de novo ou mande só o texto.");
    } finally {
      setGerando(false);
    }
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button size="lg" className="col-span-2" variant={destaque ? "default" : "outline"} disabled={gerando} onClick={() => mandar("jpg")}><Share2 /> Mandar recibo</Button>
      <Button variant="secondary" disabled={gerando} onClick={() => mandar("pdf")}><FileText /> Em PDF</Button>
      <Button variant="secondary" asChild>
        <a href={`https://wa.me/${whatsapp(recibo.cliente?.telefone ?? null) ?? ""}?text=${encodeURIComponent(textoDoRecibo(recibo, configuracao))}`} target="_blank" rel="noreferrer"><MessageCircle /> Só o texto</a>
      </Button>
    </div>
  );
}

function QrPix({ codigo }: { codigo: string }) {
  const { lado, escuro } = matrizQr(codigo);
  let caminho = "";
  for (let l = 0; l < lado; l++) for (let c = 0; c < lado; c++) if (escuro(l, c)) caminho += `M${c + 4} ${l + 4}h1v1h-1z`;
  return (
    <div className="grid gap-4">
      <svg viewBox={`0 0 ${lado + 8} ${lado + 8}`} role="img" aria-label="QR Code do Pix" shapeRendering="crispEdges" className="mx-auto w-full max-w-80 bg-white">
        <path d={caminho} fill="#000" />
      </svg>
      <Button size="lg" onClick={() => navigator.clipboard.writeText(codigo).then(() => toast.success("Código copiado. Cole na conversa do cliente."), () => toast.error("Não foi possível copiar."))}><Copy /> Copiar Pix copia e cola</Button>
    </div>
  );
}
