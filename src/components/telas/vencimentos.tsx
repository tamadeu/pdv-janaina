"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { diasAte, listarCompromissos, quando, type Compromisso } from "@/lib/compromissos";
import { useConfiguracao } from "@/lib/configuracao";
import { db } from "@/lib/db-local";
import type { Cliente } from "@/lib/dominio";
import { dataCurta, dia, reais, whatsapp } from "@/lib/formato";
import { anularRecebimento, depositarCheque, desfazerDeposito } from "@/lib/operacoes";
import { linhaPix, type Negocio } from "@/lib/recibo";
import { ir } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { AvisosNoCelular } from "../avisos";
import { Cabecalho, Lista, Vazio } from "../comuns";

export const lerCompromissos = async () =>
  listarCompromissos({ vendas: await db.vendas.toArray(), pagamentos: await db.pagamentos.toArray(), clientes: await db.clientes.toArray() }, dia());

const GRUPOS: [string, (dias: number) => boolean][] = [
  ["Em atraso", (d) => d < 0],
  ["Hoje", (d) => d === 0],
  ["Próximos 7 dias", (d) => d > 0 && d <= 7],
  ["Depois", (d) => d > 7],
];

function mensagem(c: Compromisso, hoje: string, negocio: Negocio) {
  const d = diasAte(c.data, hoje);
  const situacao = d < 0 ? `venceu em ${dataCurta(c.data)}` : d === 0 ? "vence hoje" : d === 1 ? `vence amanhã, ${dataCurta(c.data)}` : `vence em ${dataCurta(c.data)}`;
  const item = c.detalhe.startsWith("parcela") ? `A ${c.detalhe}` : `O ${c.detalhe}`;
  return [`Olá, ${c.nome.split(" ")[0]}! Passando para lembrar.`, c.detalhe.startsWith("cheque devolvido") ? `O cheque do ${c.detalhe.slice("cheque devolvido do ".length)}, no valor de ${reais(c.valor)}, foi devolvido.` : `${item}, no valor de ${reais(c.valor)}, ${situacao}.`, negocio.chavePix && `\n${linhaPix(negocio.chavePix, negocio.titularPix)}`].filter(Boolean).join("\n");
}

export function Vencimentos() {
  const configuracao = useConfiguracao();
  const hoje = dia();
  const dados = useLiveQuery(async () => ({ lista: await lerCompromissos(), clientes: new Map((await db.clientes.toArray()).map((c) => [c.id, c])) }), [hoje]);
  return (
    <>
      <Cabecalho titulo="Vencimentos" volta={{}} />
      <div className="grid gap-6 px-4">
        {dados?.lista.length === 0 && <Vazio titulo="Nada para cobrar" texto="Parcelas do fiado com data combinada e cheques para depositar aparecem aqui." />}
        {dados && GRUPOS.map(([titulo, cabe]) => {
          const itens = dados.lista.filter((c) => cabe(diasAte(c.data, hoje)));
          if (!itens.length) return null;
          return (
            <section key={titulo} className="grid gap-2">
              <div className="flex items-baseline justify-between"><h2 className="text-lg font-bold">{titulo}</h2><span className="font-semibold">{reais(itens.reduce((s, c) => s + c.valor, 0))}</span></div>
              <Lista>{itens.map((c) => <Linha key={c.id} c={c} hoje={hoje} cliente={dados.clientes.get(c.clienteId)} negocio={configuracao} />)}</Lista>
            </section>
          );
        })}
        <AvisosNoCelular />
      </div>
    </>
  );
}

function Linha({ c, hoje, cliente, negocio }: { c: Compromisso; hoje: string; cliente?: Cliente; negocio: Negocio }) {
  const atrasado = c.data < hoje;
  const zap = whatsapp(cliente?.telefone ?? null);
  return (
    <li className="grid gap-2 px-4 py-3">
      <button className="flex items-start justify-between gap-3 text-left" onClick={() => ir(c.vendaId ? { tela: "venda", id: c.vendaId } : { tela: "cliente", id: c.clienteId })}>
        <span className="min-w-0">
          <span className="block font-semibold">{c.nome}</span>
          <span className="block text-muted-foreground first-letter:uppercase">{c.detalhe}</span>
          <span className={cn("block first-letter:uppercase", atrasado && "font-semibold text-rosa-tinta")}>{quando(c.data, hoje)}</span>
        </span>
        <span className="text-lg font-semibold whitespace-nowrap">{reais(c.valor)}</span>
      </button>
      <div className="flex gap-2">
        {c.tipo === "parcela" ? (
          <>
            <Button size="sm" className="h-11 flex-1" onClick={() => ir({ tela: "cliente", id: c.clienteId, g: "receber", valor: String(c.valor) })}>Receber</Button>
            {zap && <Button size="sm" variant="secondary" className="h-11 flex-1" asChild><a href={`https://wa.me/${zap}?text=${encodeURIComponent(mensagem(c, hoje, negocio))}`} target="_blank" rel="noreferrer"><MessageCircle /> Lembrar cliente</a></Button>}
          </>
        ) : (
          <>
            <Button size="sm" className="h-11 flex-1" onClick={async () => { await depositarCheque(c.id); toast.success("Cheque depositado.", { duration: 5000, action: { label: "Desfazer", onClick: () => void desfazerDeposito(c.id) } }); }}>Já depositei</Button>
            <AlertDialog>
              <AlertDialogTrigger asChild><Button size="sm" variant="ghost" className="h-11 flex-1 text-destructive">Cheque voltou</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>O cheque de {c.nome} voltou?</AlertDialogTitle>
                  <AlertDialogDescription className="text-base">Os {reais(c.valor)} deixam de contar como recebidos e voltam para a dívida do cliente.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Não</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => anularRecebimento(c.id)}>Voltou</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>
    </li>
  );
}
