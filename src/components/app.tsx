"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChartNoAxesColumn, Package, ReceiptText, ShoppingBasket, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCarrinho } from "@/lib/carrinho";
import { contarPendentes, lerMeta } from "@/lib/db-local";
import { dataHora } from "@/lib/formato";
import { ir, useRota } from "@/lib/rota";
import { entrar, iniciarSync, sair, sincronizar, useEstadoSync } from "@/lib/sync";
import { renovarAvisos } from "@/lib/avisos";
import { cn } from "@/lib/utils";
import { Campo, Gaveta } from "./comuns";
import { Configuracoes } from "./telas/configuracoes";
import { DetalheCliente, FormCliente, ListaClientes } from "./telas/clientes";
import { DetalheEncomenda, ListaEncomendas } from "./telas/encomendas";
import { Pedido } from "./telas/pedido";
import { DetalhePedido, ListaPedidos } from "./telas/pedidos";
import { DetalheProduto, FormProduto, ListaProdutos } from "./telas/produtos";
import { Relatorios } from "./telas/relatorios";
import { DetalheVenda, ListaVendas } from "./telas/vendas";
import { Vencimentos } from "./telas/vencimentos";
import { Vender } from "./telas/vender";

const ABAS = [
  { tela: "", nome: "Vender", Icone: ShoppingBasket },
  { tela: "vendas", nome: "Vendas", Icone: ReceiptText },
  { tela: "clientes", nome: "Clientes", Icone: Users },
  { tela: "produtos", nome: "Produtos", Icone: Package },
  { tela: "relatorios", nome: "Relatórios", Icone: ChartNoAxesColumn },
];

function Tela({ rota }: { rota: Record<string, string> }) {
  switch (rota.tela) {
    case "pedido": return <Pedido />;
    case "vendas": return <ListaVendas />;
    case "venda": return <DetalheVenda id={rota.id} nova={rota.nova === "1"} />;
    case "clientes": return <ListaClientes />;
    case "cliente": return <DetalheCliente id={rota.id} />;
    case "cliente-form": return <FormCliente id={rota.id} paraPedido={rota.para === "pedido"} />;
    case "produtos": return <ListaProdutos />;
    case "produto": return <DetalheProduto id={rota.id} />;
    case "produto-form": return <FormProduto id={rota.id} />;
    case "configuracoes": return <Configuracoes />;
    case "pedidos": return <ListaPedidos />;
    case "pedido-recebido": return <DetalhePedido id={rota.id} />;
    case "encomendas": return <ListaEncomendas />;
    case "encomenda": return <DetalheEncomenda id={rota.id} />;
    case "vencimentos": return <Vencimentos />;
    case "relatorios": return <Relatorios />;
    default: return <Vender />;
  }
}

export function App() {
  const rota = useRota();
  const logado = useLiveQuery(() => lerMeta("logado", false), []);

  useEffect(() => registrarServiceWorker(), []);
  useEffect(() => {
    if (!logado) return;
    void renovarAvisos();
    return iniciarSync();
  }, [logado]);

  if (logado === undefined) return null;
  if (!logado) return <Entrar />;
  const aba = ABAS.some((a) => a.tela === (rota.tela ?? ""));
  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <main className={cn(aba ? "pb-24" : "pb-6")}>
        <Tela key={`${rota.tela}:${rota.id}`} rota={rota} />
      </main>
      {aba && <Abas atual={rota.tela ?? ""} />}
      <Sincronizacao />
    </div>
  );
}

function Abas({ atual }: { atual: string }) {
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-lg">
        {ABAS.map(({ tela, nome, Icone }) => (
          <button
            key={tela}
            aria-current={tela === atual ? "page" : undefined}
            onClick={() => tela !== atual && ir(tela ? { tela } : {})}
            className={cn("flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-sm font-medium text-muted-foreground", tela === atual && "font-semibold text-primary shadow-[inset_0_3px_0_var(--primary)]")}
          >
            <Icone className="size-6" aria-hidden />
            {nome}
          </button>
        ))}
      </div>
    </nav>
  );
}

function FormSenha({ aoEntrar }: { aoEntrar?: () => void }) {
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setEnviando(true);
        const falha = await entrar(senha);
        setEnviando(false);
        setErro(falha);
        if (!falha) aoEntrar?.();
      }}
    >
      <Campo rotulo="Senha">
        {(id) => <Input id={id} type="password" autoComplete="current-password" required value={senha} aria-invalid={!!erro} onChange={(e) => setSenha(e.target.value)} />}
      </Campo>
      {erro && <p role="alert" className="font-medium text-destructive">{erro}</p>}
      <Button size="lg" disabled={enviando}>{enviando ? "Entrando" : "Entrar"}</Button>
    </form>
  );
}

function Entrar() {
  return (
    <main className="grid min-h-dvh content-center bg-primary p-5">
      <div className="picote mx-auto w-full max-w-sm bg-card p-6">
        <h1 className="mt-3 mb-6 text-4xl font-bold">PDV Janaina</h1>
        <FormSenha />
      </div>
    </main>
  );
}

function Sincronizacao() {
  const estado = useEstadoSync();
  const pendentes = useLiveQuery(contarPendentes, []) ?? 0;
  const ultima = useLiveQuery(() => lerMeta<string | null>("ultimaSync", null), []);
  const itens = useCarrinho().itens.length;
  return (
    <Gaveta nome="sync" titulo="Cópia no servidor">
      <div className="grid gap-4 pb-2">
        <p>
          {pendentes
            ? `${pendentes} ${pendentes === 1 ? "registro está" : "registros estão"} só neste celular. ${estado === "erro" ? "O servidor recusou o último envio; o app tenta de novo a cada minuto." : "Vão para o servidor assim que houver internet."}`
            : "Tudo o que foi feito neste celular já está no servidor."}
        </p>
        {ultima && <p className="text-muted-foreground">Último envio em {dataHora(ultima)}.</p>}
        {estado === "sessao" ? (
          <>
            <p className="font-medium">A sessão terminou. Entre de novo para enviar; nada foi perdido.</p>
            <FormSenha />
          </>
        ) : (
          <Button onClick={() => void sincronizar()} disabled={estado === "enviando"}>{estado === "enviando" ? "Enviando" : "Enviar agora"}</Button>
        )}
        <AlertDialog>
          <AlertDialogTrigger asChild><Button variant="ghost" className="text-destructive">Sair deste celular</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sair deste celular?</AlertDialogTitle>
              <AlertDialogDescription className="text-base">
                {pendentes
                  ? `Há ${pendentes} ${pendentes === 1 ? "registro que ainda não foi enviado" : "registros que ainda não foram enviados"}. Conecte à internet e envie antes de sair.`
                  : `Os dados saem do aparelho e continuam no servidor.${itens ? " O pedido em aberto será descartado." : ""}`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Ficar</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={pendentes > 0} onClick={() => sair().catch(() => toast.error("Sem internet para sair. Tente quando houver sinal."))}>Sair</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Gaveta>
  );
}

function registrarServiceWorker() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  const tinhaAntes = !!navigator.serviceWorker.controller;
  let recarregou = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!tinhaAntes || recarregou) return;
    recarregou = true;
    location.reload();
  });
  const avisar = (sw: ServiceWorker) =>
    toast("Há uma versão nova do app.", { duration: Infinity, action: { label: "Atualizar", onClick: () => sw.postMessage("ativar") } });
  navigator.serviceWorker.register("/sw.js").then((r) => {
    if (r.waiting && r.active) avisar(r.waiting);
    r.addEventListener("updatefound", () => {
      const sw = r.installing;
      sw?.addEventListener("statechange", () => sw.state === "installed" && r.active && avisar(sw));
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine) r.update().catch(() => {});
    });
  }, console.error);
}
