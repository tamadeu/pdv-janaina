"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Minus, Plus, Settings } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { somarProduto, useCarrinho } from "@/lib/carrinho";
import { db } from "@/lib/db-local";
import { aberta, listaDeCarga, pedidoNovo, saldoPorProduto, totalItem } from "@/lib/dominio";
import { combina, dia, qtd, reais } from "@/lib/formato";
import { ir } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { FotoProduto } from "../foto";
import { lerCompromissos } from "./vencimentos";
import { Busca, Cabecalho, Lista, Vazio } from "../comuns";

const engrenagem = (
  <Button size="icon" variant="ghost" className="-mr-3" aria-label="Configurações" onClick={() => ir({ tela: "configuracoes" })}><Settings /></Button>
);

export function Vender() {
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const dados = useLiveQuery(async () => ({
    produtos: (await db.produtos.toArray()).filter((p) => p.ativo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    saldo: saldoPorProduto(await db.movimentos.toArray()),
    encomendado: new Map(listaDeCarga(await db.encomendas.toArray()).map((c) => [c.produtoId, c.quantidade])),
    pedidos: (await db.pedidos.toArray()).filter(pedidoNovo).length,
    entregas: (await db.encomendas.toArray()).filter((e) => aberta(e) && e.dataEntrega <= dia()).length,
  }), []);
  const urgentes = useLiveQuery(async () => (await lerCompromissos()).filter((c) => c.data <= dia()).length, []) ?? 0;
  const carrinho = useCarrinho();
  if (!dados) return <Cabecalho titulo="Vender" acao={engrenagem} />;

  const categorias = [...new Set(dados.produtos.map((p) => p.categoria).filter((c) => c !== null))].sort();
  const visiveis = dados.produtos.filter((p) => (!categoria || p.categoria === categoria) && combina(busca, p.nome, p.codigo, p.categoria));
  const comFotos = dados.produtos.some((p) => p.imagemId);
  const total = carrinho.itens.reduce((s, i) => s + totalItem(i.precoCentavos, i.quantidade), 0) - carrinho.descontoCentavos;

  return (
    <>
      <Cabecalho titulo="Vender" acao={engrenagem} />
      <div className={cn("grid gap-3 px-4", carrinho.itens.length && "pb-20")}>
        {dados.pedidos > 0 && (
          <button className="flex min-h-12 items-center justify-between rounded-lg bg-primary px-4 text-left font-medium text-primary-foreground" onClick={() => ir({ tela: "pedidos" })}>
            <span>{dados.pedidos} {dados.pedidos === 1 ? "pedido novo" : "pedidos novos"} de cliente</span>
            <span className="underline underline-offset-4">Ver</span>
          </button>
        )}
        {dados.entregas > 0 && (
          <button className="flex min-h-12 items-center justify-between rounded-lg bg-secondary px-4 text-left font-medium" onClick={() => ir({ tela: "encomendas" })}>
            <span>{dados.entregas} {dados.entregas === 1 ? "entrega" : "entregas"} até hoje</span>
            <span className="underline underline-offset-4">Ver</span>
          </button>
        )}
        {urgentes > 0 && (
          <button className="flex min-h-12 items-center justify-between rounded-lg bg-amarela px-4 text-left font-medium text-amarela-tinta" onClick={() => ir({ tela: "vencimentos" })}>
            <span>{urgentes} {urgentes === 1 ? "vencimento" : "vencimentos"} até hoje</span>
            <span className="underline underline-offset-4">Ver</span>
          </button>
        )}
        {dados.produtos.length === 0 ? (
          <Vazio titulo="Cadastre o primeiro produto" texto="Os produtos cadastrados aparecem aqui, prontos para vender.">
            <Button onClick={() => ir({ tela: "produto-form" })}>Cadastrar produto</Button>
          </Vazio>
        ) : (
          <>
            <Busca valor={busca} onValor={setBusca} dica="Buscar por nome ou código" />
            {categorias.length > 1 && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
                {[null, ...categorias].map((c) => (
                  <Button key={c ?? ""} size="sm" variant={c === categoria ? "default" : "secondary"} aria-pressed={c === categoria} onClick={() => setCategoria(c)}>
                    {c ?? "Tudo"}
                  </Button>
                ))}
              </div>
            )}
            {visiveis.length === 0 ? (
              <p className="py-6 text-muted-foreground">Nenhum produto encontrado para essa busca.</p>
            ) : (
              <Lista>
                {visiveis.map((p) => {
                  const noPedido = carrinho.itens.find((i) => i.produtoId === p.id)?.quantidade ?? 0;
                  const resta = (dados.saldo.get(p.id) ?? 0) - noPedido;
                  return (
                    <li key={p.id} className={cn("flex items-center", noPedido > 0 && "bg-accent")}>
                      <button className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left" onClick={() => somarProduto(p, 1000)} aria-label={`Adicionar ${p.nome}`}>
                        {comFotos && <FotoProduto id={p.imagemId} className="size-14" />}
                        <span className="min-w-0">
                        <span className="block leading-snug font-semibold">{p.nome}</span>
                        <span className="flex flex-wrap gap-x-3 text-base">
                          <span>{reais(p.precoCentavos)} / {p.unidade}</span>
                          <span className={cn("text-muted-foreground", resta <= 0 && "font-medium text-destructive")}>
                            {resta < 0 ? `faltam ${qtd(-resta)}` : resta === 0 ? "acabou" : `restam ${qtd(resta)}`}
                          </span>
                          {dados.encomendado.has(p.id) && <span className="text-muted-foreground">{qtd(dados.encomendado.get(p.id)!)} de encomenda</span>}
                        </span>
                        </span>
                      </button>
                      {noPedido > 0 && (
                        <>
                          <Button size="icon" variant="ghost" aria-label={`Tirar um ${p.nome}`} onClick={() => somarProduto(p, -1000)}><Minus /></Button>
                          <span className="min-w-7 text-center text-lg font-semibold">{qtd(noPedido)}</span>
                        </>
                      )}
                      <Button size="icon" variant="ghost" className="mr-1 text-primary" aria-label={`Mais um ${p.nome}`} onClick={() => somarProduto(p, 1000)}><Plus className="size-6" /></Button>
                    </li>
                  );
                })}
              </Lista>
            )}
          </>
        )}
      </div>
      {carrinho.itens.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-lg p-3">
          <Button size="lg" className="h-16 w-full justify-between shadow-lg" onClick={() => ir({ tela: "pedido" })}>
            <span>Ver pedido ({carrinho.itens.length} {carrinho.itens.length === 1 ? "item" : "itens"})</span>
            <span className="font-placa text-2xl font-bold">{reais(total)}</span>
          </Button>
        </div>
      )}
    </>
  );
}
