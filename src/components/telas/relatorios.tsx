"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { db } from "@/lib/db-local";
import { contasPorCliente, nomeForma, resumoDoPeriodo, saldoPorProduto, totalItem } from "@/lib/dominio";
import { dia, diaMais, qtd, reais } from "@/lib/formato";
import { ir } from "@/lib/rota";
import { Cabecalho, Campo, ESTILO_FORMA, Lista } from "../comuns";

const inicioDoMes = () => `${dia().slice(0, 8)}01`;
const PERIODOS = { hoje: "Hoje", semana: "7 dias", mes: "Este mês", outro: "Outro" };
type Periodo = keyof typeof PERIODOS;
/** Meia-noite local do dia, em ISO. */
const inicio = (d: string, mais = 0) => {
  const [a, m, x] = d.split("-").map(Number);
  return new Date(a, m - 1, x + mais).toISOString();
};

export function Relatorios() {
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [de, setDe] = useState(inicioDoMes);
  const [ate, setAte] = useState(() => dia());
  const [d1, d2] = periodo === "hoje" ? [dia(), dia()] : periodo === "semana" ? [diaMais(-6), dia()] : periodo === "mes" ? [inicioDoMes(), dia()] : [de, ate];

  const r = useLiveQuery(async () => {
    const [desde, antes] = [inicio(d1), inicio(d2, 1)];
    const faixa = <T,>(t: { where(c: string): { between(a: string, b: string): { toArray(): Promise<T[]> } } }) => t.where("criadoEm").between(desde, antes).toArray();
    const resumo = resumoDoPeriodo({ vendas: await faixa(db.vendas), itens: await faixa(db.itens), pagamentos: await faixa(db.pagamentos) }, desde, antes);
    const contas = [...contasPorCliente(await db.vendas.toArray(), await db.pagamentos.toArray(), dia()).values()];
    const cheques = (await db.pagamentos.toArray()).filter((p) => p.bomPara && !p.depositadoEm && !p.canceladoEm);
    const saldo = saldoPorProduto(await db.movimentos.toArray());
    const produtos = await db.produtos.toArray();
    return {
      ...resumo,
      fiado: contas.reduce((s, c) => s + Math.max(0, c.saldo), 0),
      vencido: contas.reduce((s, c) => s + c.vencido, 0),
      cheques: cheques.reduce((s, p) => s + p.valorCentavos, 0),
      emEstoque: produtos.reduce((s, p) => s + totalItem(p.custoCentavos, Math.max(0, saldo.get(p.id) ?? 0)), 0),
    };
  }, [d1, d2]);

  return (
    <>
      <Cabecalho titulo="Relatórios" />
      <div className="grid gap-4 px-4">
        <ToggleGroup type="single" spacing={2} variant="outline" value={periodo} onValueChange={(v) => v && setPeriodo(v as Periodo)} className="flex-wrap" aria-label="Período">
          {Object.entries(PERIODOS).map(([k, n]) => <ToggleGroupItem key={k} value={k} className={ESTILO_FORMA}>{n}</ToggleGroupItem>)}
        </ToggleGroup>
        {periodo === "outro" && (
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="De">{(i) => <Input id={i} type="date" max={ate} value={de} onChange={(e) => e.target.value && setDe(e.target.value)} />}</Campo>
            <Campo rotulo="Até">{(i) => <Input id={i} type="date" min={de} value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} />}</Campo>
          </div>
        )}
        {r && (
          <>
            <section className="picote grid gap-3 bg-card px-4 pb-4">
              <div className="flex items-end justify-between"><h2 className="text-lg font-bold">Vendido</h2><span className="font-placa text-4xl font-bold">{reais(r.vendido)}</span></div>
              <dl className="grid divide-y border-t">
                <Linha nome="Vendas" valor={String(r.quantidade)} />
                <Linha nome="Média por venda" valor={reais(r.ticket)} />
                <Linha nome="Lucro sobre o custo" valor={reais(r.lucro)} />
              </dl>
            </section>
            <Bloco titulo="Entrou no período" valor={reais(r.recebido)}>
              {r.formas.map(([f, v]) => <Linha key={f} nome={nomeForma(f)} valor={reais(v)} />)}
            </Bloco>
            <section className="grid gap-2">
              <h2 className="text-lg font-bold">Mais vendidos</h2>
              {r.produtos.length === 0 ? <p className="text-muted-foreground">Nenhuma venda neste período.</p> : (
                <Lista>
                  {r.produtos.slice(0, 10).map((p, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span><span className="block font-medium">{p.nome}</span><span className="text-muted-foreground">{qtd(p.quantidade, p.unidade)}</span></span>
                      <span className="font-semibold">{reais(p.total)}</span>
                    </li>
                  ))}
                </Lista>
              )}
            </section>
            <section className="grid gap-2">
              <h2 className="text-lg font-bold">Situação de hoje</h2>
              <button className="flex items-center justify-between rounded-lg bg-rosa px-4 py-3 text-left text-rosa-tinta" onClick={() => ir({ tela: "clientes" })}>
                <span><span className="block font-semibold">Fiado a receber</span>{r.vencido > 0 && <span>{reais(r.vencido)} vencidos</span>}</span>
                <span className="text-xl font-bold">{reais(r.fiado)}</span>
              </button>
              {r.cheques > 0 && (
                <button className="flex items-center justify-between rounded-lg bg-amarela px-4 py-3 text-left text-amarela-tinta" onClick={() => ir({ tela: "vencimentos" })}>
                  <span><span className="block font-semibold">Cheques a depositar</span><span>Já contados em Cheque</span></span>
                  <span className="text-xl font-bold">{reais(r.cheques)}</span>
                </button>
              )}
              <div className="flex justify-between rounded-lg bg-card px-4 py-3"><span className="font-semibold">Estoque a preço de custo</span><span className="text-xl font-bold">{reais(r.emEstoque)}</span></div>
            </section>
          </>
        )}
      </div>
    </>
  );
}

const Linha = ({ nome, valor }: { nome: string; valor: string }) => (
  <div className="flex justify-between py-2"><dt>{nome}</dt><dd className="font-semibold">{valor}</dd></div>
);
const Bloco = ({ titulo, valor, children }: { titulo: string; valor: string; children: React.ReactNode }) => (
  <section className="rounded-lg bg-card p-4">
    <div className="flex items-baseline justify-between"><h2 className="text-lg font-bold">{titulo}</h2><span className="font-placa text-2xl font-bold">{valor}</span></div>
    <dl className="mt-2 divide-y">{children}</dl>
  </section>
);
