"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CalendarClock, MapPin, MessageCircle, Navigation, Pencil, Phone, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { mudarCarrinho } from "@/lib/carrinho";
import { useConfiguracao } from "@/lib/configuracao";
import { db } from "@/lib/db-local";
import { aberta, contaDoCliente, contasPorCliente, nomeForma, nomeParcela, totalEncomenda, type Cliente, type Forma } from "@/lib/dominio";
import { combina, dataCurta, dataHora, dia, reais, whatsapp } from "@/lib/formato";
import { anularRecebimento, receberFiado, salvarCliente } from "@/lib/operacoes";
import { linhaPix } from "@/lib/recibo";
import { abrirGaveta, fecharGaveta, ir, useRota, voltar } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { repetirPedido } from "../repetir";
import { Busca, Cabecalho, Campo, CampoDinheiro, EscolherForma, Gaveta, Lista, Vazio } from "../comuns";

export function ListaClientes() {
  const [busca, setBusca] = useState("");
  const [soDevendo, setSoDevendo] = useState(false);
  const dados = useLiveQuery(async () => {
    const contas = contasPorCliente(await db.vendas.toArray(), await db.pagamentos.toArray(), dia());
    const clientes = (await db.clientes.toArray())
      .map((c) => ({ ...c, saldo: contas.get(c.id)?.saldo ?? 0, vencido: contas.get(c.id)?.vencido ?? 0 }))
      .filter((c) => c.ativo || c.saldo !== 0)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return { clientes, total: clientes.reduce((s, c) => s + Math.max(0, c.saldo), 0) };
  }, []);
  const novo = <Button size="sm" onClick={() => ir({ tela: "cliente-form" })}><Plus /> Cliente</Button>;
  if (!dados) return <Cabecalho titulo="Clientes">{novo}</Cabecalho>;
  const visiveis = dados.clientes
    .filter((c) => (!soDevendo || c.saldo > 0) && combina(busca, c.nome, c.propriedade, c.municipio, c.telefone))
    .sort((a, b) => (soDevendo ? b.vencido - a.vencido || b.saldo - a.saldo : 0));

  return (
    <>
      <Cabecalho titulo="Clientes">{novo}</Cabecalho>
      <div className="grid gap-3 px-4">
        {dados.clientes.length === 0 ? (
          <Vazio titulo="Nenhum cliente ainda" texto="Cadastre as fazendas e agropecuárias que você visita para vender fiado e marcar a localização no mapa." />
        ) : (
          <>
            {dados.total > 0 && (
              <button aria-pressed={soDevendo} onClick={() => setSoDevendo(!soDevendo)} className="picote flex items-end justify-between bg-rosa px-4 pb-4 text-left text-rosa-tinta">
                <span><span className="block text-lg font-bold">Fiado a receber</span><span className="underline underline-offset-4">{soDevendo ? "Mostrar todos" : "Ver quem deve"}</span></span>
                <span className="font-placa text-3xl font-bold">{reais(dados.total)}</span>
              </button>
            )}
            {dados.total > 0 && <Button variant="secondary" onClick={() => ir({ tela: "vencimentos" })}><CalendarClock /> Vencimentos e lembretes</Button>}
            <Busca valor={busca} onValor={setBusca} dica="Buscar por nome, fazenda ou cidade" />
            {visiveis.length === 0 && <p className="py-6 text-muted-foreground">Nenhum cliente encontrado.</p>}
            <Lista>
              {visiveis.map((c) => (
                <li key={c.id}>
                  <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => ir({ tela: "cliente", id: c.id })}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{c.nome}</span>
                      <span className="block truncate text-muted-foreground">{[c.propriedade, c.municipio].filter(Boolean).join(", ")}</span>
                    </span>
                    <Saldo saldo={c.saldo} vencido={c.vencido} />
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

function Saldo({ saldo, vencido }: { saldo: number; vencido: number }) {
  if (saldo === 0) return null;
  return (
    <span className="text-right">
      <span className={cn("block font-semibold", saldo > 0 ? "text-rosa-tinta" : "text-pago")}>{reais(Math.abs(saldo))}</span>
      <span className={cn("block text-sm", vencido > 0 ? "rounded-sm bg-rosa px-1.5 font-semibold text-rosa-tinta" : "text-muted-foreground")}>{saldo < 0 ? "crédito" : vencido > 0 ? "vencido" : "a vencer"}</span>
    </span>
  );
}

export function DetalheCliente({ id }: { id: string }) {
  const { chavePix, titularPix } = useConfiguracao();
  const dados = useLiveQuery(async () => {
    const cliente = await db.clientes.get(id ?? "");
    if (!cliente) return null;
    const vendas = await db.vendas.where("clienteId").equals(id).toArray();
    const pagamentos = await db.pagamentos.where("clienteId").equals(id).toArray();
    const encomendas = (await db.encomendas.where("clienteId").equals(id).toArray()).filter(aberta).sort((a, b) => a.dataEntrega.localeCompare(b.dataEntrega));
    return { cliente, vendas, encomendas, conta: contaDoCliente(vendas, pagamentos, dia()), avulsos: pagamentos.filter((p) => !p.vendaId).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)) };
  }, [id]);
  const volta = { tela: "clientes" };
  if (!dados) return <><Cabecalho titulo="Cliente" volta={volta} />{dados === null && <p className="px-4">Este cliente não está neste celular.</p>}</>;
  const { cliente: c, conta, avulsos, vendas, encomendas } = dados;
  const ultima = vendas.filter((v) => !v.canceladaEm).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).at(0);
  const zap = whatsapp(c.telefone);
  const cobranca = `Olá, ${c.nome.split(" ")[0]}! Sua conta comigo está em ${reais(conta.saldo)}.\n\n${conta.abertas.map((a) => `Pedido nº ${a.venda.numero}, de ${dataCurta(dia(new Date(a.venda.criadoEm)))}: ${reais(a.aberto)}${a.parcelas.filter((p) => p.aberto > 0 && p.vencimento).map((p) => (p.total > 1 || !p.numero ? `\n  ${nomeParcela(p)}, até ${dataCurta(p.vencimento!)}: ${reais(p.aberto)}` : ` (até ${dataCurta(p.vencimento!)})`)).join("")}`).join("\n")}${chavePix ? `\n\n${linhaPix(chavePix, titularPix)}` : ""}`;
  const fechadas = vendas.filter((v) => !conta.abertas.some((a) => a.venda.id === v.id)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));

  return (
    <>
      <Cabecalho titulo={c.nome} volta={volta}>
        <Button size="icon" variant="ghost" aria-label="Editar cliente" onClick={() => ir({ tela: "cliente-form", id })}><Pencil /></Button>
      </Cabecalho>
      <div className="grid gap-4 px-4">
        {(c.propriedade || c.municipio || c.referencia || c.observacao) && (
          <div>
            <p className="text-lg">{[c.propriedade, c.municipio].filter(Boolean).join(", ")}</p>
            {c.referencia && <p className="text-muted-foreground">{c.referencia}</p>}
            {c.observacao && <p className="mt-1 whitespace-pre-line">{c.observacao}</p>}
          </div>
        )}
        <div className="flex flex-wrap gap-2 empty:hidden">
          {c.latitude !== null && c.longitude !== null && <Button variant="secondary" asChild><a href={`https://www.google.com/maps/dir/?api=1&destination=${c.latitude},${c.longitude}`} target="_blank" rel="noreferrer"><Navigation /> Como chegar</a></Button>}
          {c.telefone && <Button variant="secondary" asChild><a href={`tel:${c.telefone.replace(/[^\d+]/g, "")}`}><Phone /> Ligar</a></Button>}
          {zap && <Button variant="secondary" asChild><a href={`https://wa.me/${zap}`} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>}
        </div>

        <section className={cn("picote grid gap-3 px-4 pb-4", conta.saldo > 0 ? "bg-rosa text-rosa-tinta" : "bg-card")}>
          <div className="flex items-end justify-between">
            <span>
              <h2 className="text-lg font-bold">{conta.saldo > 0 ? "Deve" : conta.saldo < 0 ? "Tem de crédito" : "Conta em dia"}</h2>
              {conta.vencido > 0 && <span>{reais(conta.vencido)} já venceram</span>}
            </span>
            <span className="font-placa text-4xl font-bold">{reais(Math.abs(conta.saldo))}</span>
          </div>
          {conta.saldo > 0 && (
            <div className="flex gap-2">
              <Button className="flex-1 bg-rosa-tinta hover:bg-rosa-tinta/90" onClick={() => abrirGaveta("receber")}>Receber</Button>
              {zap && <Button variant="outline" className="border-rosa-tinta/40" asChild><a href={`https://wa.me/${zap}?text=${encodeURIComponent(cobranca)}`} target="_blank" rel="noreferrer">Mandar extrato</a></Button>}
            </div>
          )}
        </section>

        <Button size="lg" onClick={() => { mudarCarrinho((k) => ({ ...k, clienteId: id })); ir({}); }}>Vender para este cliente</Button>
        {ultima && <Button variant="secondary" onClick={() => repetirPedido(ultima.id)}><RotateCcw /> Repetir pedido de {dataCurta(dia(new Date(ultima.criadoEm)))}</Button>}

        {encomendas.length > 0 && (
          <Secao titulo="Encomendas">
            {encomendas.map((e) => (
              <li key={e.id}>
                <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => ir({ tela: "encomenda", id: e.id })}>
                  <span><span className="block font-semibold">Para {dataCurta(e.dataEntrega)}</span><span className="block text-muted-foreground">{e.itens.map((i) => i.nome).join(", ")}</span></span>
                  <span className="text-lg font-semibold">{reais(totalEncomenda(e))}</span>
                </button>
              </li>
            ))}
          </Secao>
        )}

        {conta.abertas.length > 0 && (
          <Secao titulo="Em aberto">
            {conta.abertas.map(({ venda: v, aberto, vencida, parcelas }) => {
              const abertas = parcelas.filter((p) => p.aberto > 0);
              const prox = abertas.find((p) => p.vencimento);
              const contadas = abertas.filter((p) => p.numero);
              const faltam = abertas.some((p) => !p.numero) ? "Cheque devolvido. " : contadas[0]?.total > 1 ? `Faltam ${contadas.length} de ${contadas[0].total} parcelas. ` : "";
              return <LinhaVenda key={v.id} id={v.id} titulo={`Nº ${v.numero}, ${dataCurta(dia(new Date(v.criadoEm)))}`} detalhe={`${faltam}${prox ? `${prox.vencida ? "Venceu" : "Vence"} em ${dataCurta(prox.vencimento!)}` : "Sem data combinada"}`} alerta={vencida} valor={aberto} />;
            })}
          </Secao>
        )}
        {avulsos.length > 0 && (
          <Secao titulo="Recebimentos">
            {avulsos.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1 pr-2 pl-4">
                <span className="min-w-0 flex-1">
                  <span className={cn("block font-semibold", p.canceladoEm && "text-muted-foreground line-through")}>{reais(p.valorCentavos)}</span>
                  <span className="block text-muted-foreground">{nomeForma(p.forma)}{p.bomPara && ` para ${dataCurta(p.bomPara)}`}, {dataHora(p.criadoEm)}</span>
                </span>
                {p.canceladoEm ? <span className="p-3 text-sm text-muted-foreground">Anulado</span> : (
                  <AlertDialog>
                    <AlertDialogTrigger asChild><Button variant="ghost" className="text-destructive">Anular</Button></AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Anular recebimento de {reais(p.valorCentavos)}?</AlertDialogTitle>
                        <AlertDialogDescription className="text-base">O valor volta para a dívida do cliente.</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Manter</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" onClick={() => anularRecebimento(p.id)}>Anular</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </li>
            ))}
          </Secao>
        )}
        {fechadas.length > 0 && (
          <Secao titulo="Vendas pagas ou canceladas">
            {fechadas.slice(0, 50).map((v) => (
              <LinhaVenda key={v.id} id={v.id} titulo={`Nº ${v.numero}, ${dataCurta(dia(new Date(v.criadoEm)))}`} detalhe={v.canceladaEm ? "Cancelada" : "Paga"} valor={v.totalCentavos} />
            ))}
          </Secao>
        )}
      </div>
      <Gaveta nome="receber" titulo={`Receber de ${c.nome}`} descricao={`Deve ${reais(conta.saldo)}`}><Receber clienteId={id} saldo={conta.saldo} /></Gaveta>
    </>
  );
}

const Secao = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="grid gap-2"><h2 className="text-lg font-bold">{titulo}</h2><Lista>{children}</Lista></section>
);
const LinhaVenda = ({ id, titulo, detalhe, valor, alerta }: { id: string; titulo: string; detalhe: string; valor: number; alerta?: boolean }) => (
  <li>
    <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => ir({ tela: "venda", id })}>
      <span><span className="block font-semibold">{titulo}</span><span className={cn("block text-muted-foreground", alerta && "font-semibold text-rosa-tinta")}>{detalhe}</span></span>
      <span className="text-lg font-semibold">{reais(valor)}</span>
    </button>
  </li>
);

function Receber({ clienteId, saldo }: { clienteId: string; saldo: number }) {
  // Vindo de Vencimentos, já traz o valor da parcela.
  const [valor, setValor] = useState(Number(useRota().valor) || Math.max(0, saldo));
  const [chequePara, setChequePara] = useState(() => dia());
  const { formas } = useConfiguracao();
  const [escolhida, setForma] = useState<Forma>();
  const forma = escolhida ?? (formas.includes("pix") ? "pix" : formas[0]);
  const [gravando, setGravando] = useState(false);
  return (
    <form className="grid gap-4" onSubmit={async (e) => {
      e.preventDefault();
      setGravando(true);
      await receberFiado(clienteId, forma, valor, chequePara || null);
      toast.success(`${reais(valor)} recebidos.`);
      fecharGaveta();
    }}>
      <Campo rotulo="Valor recebido" dica="Abate primeiro o que vence antes.">{(id) => <CampoDinheiro id={id} valor={valor} onValor={setValor} className="h-14 text-2xl" />}</Campo>
      <EscolherForma valor={forma} onValor={setForma} />
      {forma === "cheque" && <Campo rotulo="Cheque para o dia" dica="No dia, o app lembra de depositar.">{(id) => <Input id={id} type="date" value={chequePara} onChange={(e) => setChequePara(e.target.value)} />}</Campo>}
      {valor > 0 && valor !== saldo && <p className="font-medium">{valor < saldo ? `Ainda fica devendo ${reais(saldo - valor)}.` : `Passa da dívida: ${reais(valor - saldo)} ficam como crédito do cliente.`}</p>}
      <Button size="lg" disabled={!valor || gravando}>Confirmar recebimento</Button>
    </form>
  );
}

export function FormCliente({ id, paraPedido }: { id?: string; paraPedido: boolean }) {
  const atual = useLiveQuery(async () => (id ? ((await db.clientes.get(id)) ?? null) : null), [id]);
  if (atual === undefined) return null;
  return <CamposCliente atual={atual ?? undefined} paraPedido={paraPedido} />;
}

function CamposCliente({ atual, paraPedido }: { atual?: Cliente; paraPedido: boolean }) {
  const [f, setF] = useState({
    nome: atual?.nome ?? "", propriedade: atual?.propriedade ?? "", telefone: atual?.telefone ?? "", municipio: atual?.municipio ?? "",
    referencia: atual?.referencia ?? "", observacao: atual?.observacao ?? "", latitude: atual?.latitude ?? null, longitude: atual?.longitude ?? null, ativo: atual?.ativo ?? true,
  });
  const [buscando, setBuscando] = useState(false);
  const campo = (k: "nome" | "propriedade" | "telefone" | "municipio" | "referencia" | "observacao") => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const limpo = (s: string) => s.trim() || null;

  function marcarLocal() {
    if (!navigator.geolocation) return toast.error("Este aparelho não informa a localização.");
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setBuscando(false); setF((x) => ({ ...x, latitude: coords.latitude, longitude: coords.longitude })); toast.success(`Local marcado, com margem de ${Math.round(coords.accuracy)} m.`); },
      (e) => { setBuscando(false); toast.error(e.code === e.PERMISSION_DENIED ? "Libere a localização para este app nas configurações do celular." : "O GPS não respondeu. Tente a céu aberto."); },
      { enableHighAccuracy: true, timeout: 30_000 },
    );
  }

  return (
    <>
      <Cabecalho titulo={atual ? "Editar cliente" : "Novo cliente"} volta={paraPedido ? { tela: "pedido" } : { tela: "clientes" }}>{null}</Cabecalho>
      <form className="grid gap-4 px-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!f.nome.trim()) return;
        const c = await salvarCliente({ ...f, nome: f.nome.trim(), propriedade: limpo(f.propriedade), telefone: limpo(f.telefone), municipio: limpo(f.municipio), referencia: limpo(f.referencia), observacao: limpo(f.observacao) }, atual);
        toast.success("Cliente salvo.");
        if (paraPedido) { mudarCarrinho((k) => ({ ...k, clienteId: c.id })); voltar({ tela: "pedido" }); }
        else if (atual) voltar({ tela: "cliente", id: c.id });
        else ir({ tela: "cliente", id: c.id }, { trocar: true });
      }}>
        <Campo rotulo="Nome">{(i) => <Input id={i} required maxLength={200} autoComplete="off" {...campo("nome")} />}</Campo>
        <Campo rotulo="Fazenda ou loja">{(i) => <Input id={i} maxLength={200} {...campo("propriedade")} />}</Campo>
        <Campo rotulo="Telefone com DDD">{(i) => <Input id={i} type="tel" maxLength={40} {...campo("telefone")} />}</Campo>
        <Campo rotulo="Cidade">{(i) => <Input id={i} maxLength={200} {...campo("municipio")} />}</Campo>
        <Campo rotulo="Como chegar" dica="Porteira, estrada, ponto de referência.">{(i) => <Textarea id={i} maxLength={2000} {...campo("referencia")} />}</Campo>
        <div className="grid gap-2 rounded-lg bg-secondary p-4">
          <p className="font-medium">{f.latitude === null ? "Está na fazenda agora? Marque o local para voltar pelo mapa. O GPS funciona sem internet." : "Local marcado no mapa."}</p>
          <Button type="button" variant="outline" disabled={buscando} onClick={marcarLocal}><MapPin /> {buscando ? "Buscando o GPS" : f.latitude === null ? "Marcar este local" : "Marcar de novo aqui"}</Button>
          {f.latitude !== null && <Button type="button" variant="ghost" onClick={() => setF((x) => ({ ...x, latitude: null, longitude: null }))}>Apagar local</Button>}
        </div>
        <Campo rotulo="Observação">{(i) => <Textarea id={i} maxLength={2000} {...campo("observacao")} />}</Campo>
        {atual && <Campo rotulo="Cliente ativo" dica="Desligado, some das listas. O histórico continua.">{(i) => <Switch id={i} checked={f.ativo} onCheckedChange={(ativo) => setF((x) => ({ ...x, ativo }))} />}</Campo>}
        <Button size="lg">Salvar cliente</Button>
      </form>
    </>
  );
}
