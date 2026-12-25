"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { lerConfiguracao } from "@/lib/configuracao";
import { FORMAS_PADRAO, nomeForma, type Forma } from "@/lib/dominio";
import { normalizar } from "@/lib/formato";
import { deduzirTipo, normalizarChave, TIPOS_CHAVE, type TipoChave } from "@/lib/pix";
import { salvarConfiguracao } from "@/lib/operacoes";
import { voltar } from "@/lib/rota";
import { Cabecalho, Campo, ESTILO_FORMA } from "../comuns";
import { AvisosNoCelular } from "../avisos";
import { CampoFoto } from "../foto";

type Dados = Awaited<ReturnType<typeof lerConfiguracao>>;

export function Configuracoes() {
  const atual = useLiveQuery(lerConfiguracao, []);
  return (
    <>
      <Cabecalho titulo="Configurações" volta={{}} />
      {atual && <Formulario atual={atual} />}
    </>
  );
}

function Formulario({ atual }: { atual: Dados }) {
  const [f, setF] = useState({
    nome: atual.nome, documento: atual.documento ?? "", telefone: atual.telefone ?? "", chavePix: atual.chavePix ?? "",
    titularPix: atual.titularPix ?? "", mensagem: atual.mensagem ?? "", prazo: String(atual.prazoFiadoDias),
  });
  const [formas, setFormas] = useState<Forma[]>(atual.formas);
  const [tipoEscolhido, setTipo] = useState<TipoChave | null>(atual.tipoChavePix ?? null);
  const tipoChave = tipoEscolhido ?? deduzirTipo(f.chavePix);
  const [proprias, setProprias] = useState(atual.formas.filter((x) => !FORMAS_PADRAO.includes(x)));
  const [novaForma, setNovaForma] = useState("");
  const [lojaAtiva, setLojaAtiva] = useState(atual.lojaAtiva ?? false);
  const [logoId, setLogoId] = useState(atual.logoId);
  const [logo, setLogo] = useState<ArrayBuffer>();
  const [gravando, setGravando] = useState(false);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const limpo = (s: string) => s.trim() || null;

  function criarForma() {
    const nome = novaForma.trim().replace(/\s+/g, " ");
    if (!nome) return;
    const igual = [...FORMAS_PADRAO, ...proprias].some((x) => [x, nomeForma(x)].some((y) => normalizar(y) === normalizar(nome)));
    if (igual || normalizar(nome) === "fiado") return toast.error(`"${nome}" já existe.`);
    setProprias([...proprias, nome]);
    setFormas([...formas, nome]);
    setNovaForma("");
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const prazoFiadoDias = Number(f.prazo.trim() || 0);
    if (!Number.isInteger(prazoFiadoDias) || prazoFiadoDias < 0 || prazoFiadoDias > 365) return toast.error("O prazo do fiado vai de 0 a 365 dias.");
    if (!f.nome.trim()) return toast.error("Informe o nome que aparece no recibo.");
    if (!formas.length) return toast.error("Deixe pelo menos uma forma de pagamento.");
    if (f.chavePix.trim() && !tipoChave) return toast.error("Escolha o tipo da chave Pix.");
    if (f.chavePix.trim() && !normalizarChave(tipoChave!, f.chavePix)) return toast.error(`A chave Pix não é válida para ${TIPOS_CHAVE[tipoChave!]}. Confira os números.`);
    setGravando(true);
    try {
      await salvarConfiguracao({
        nome: f.nome.trim(), documento: limpo(f.documento), telefone: limpo(f.telefone), chavePix: limpo(f.chavePix), titularPix: limpo(f.titularPix),
        tipoChavePix: f.chavePix.trim() ? tipoChave : null, mensagem: limpo(f.mensagem), logoId, lojaAtiva, prazoFiadoDias, formas: [...FORMAS_PADRAO, ...proprias].filter((x) => formas.includes(x)),
      }, logo);
      toast.success("Configurações salvas.");
      voltar();
    } catch (erro) {
      console.error(erro);
      toast.error("Não foi possível salvar. Tente de novo.");
      setGravando(false);
    }
  }

  return (
    <form className="grid gap-8 px-4" onSubmit={salvar}>
      <section className="grid gap-4">
        <h2 className="text-xl font-bold">Recibo</h2>
        <CampoFoto rotulo="Logo" imagemId={logoId} foto={logo} onFoto={setLogo} onTirar={() => { setLogo(undefined); setLogoId(null); }} />
        <Campo rotulo="Nome do negócio">{(i) => <Input id={i} required maxLength={100} {...campo("nome")} />}</Campo>
        <Campo rotulo="Telefone">{(i) => <Input id={i} type="tel" maxLength={40} {...campo("telefone")} />}</Campo>
        <Campo rotulo="CPF ou CNPJ" dica="Se preencher, aparece no recibo.">{(i) => <Input id={i} maxLength={30} {...campo("documento")} />}</Campo>
        <Campo rotulo="Mensagem no fim">{(i) => <Textarea id={i} maxLength={300} placeholder="Ex.: Obrigada pela preferência!" {...campo("mensagem")} />}</Campo>
      </section>
      <section className="grid gap-4">
        <h2 className="text-xl font-bold">Pix</h2>
        <Campo rotulo="Chave Pix" dica="Vai no recibo, com QR Code, e no extrato de quem ficou devendo.">{(i) => <Input id={i} maxLength={140} autoCapitalize="none" autoCorrect="off" {...campo("chavePix")} />}</Campo>
        <Campo rotulo="Tipo da chave">{(i) => (
          <NativeSelect id={i} value={tipoChave ?? ""} onChange={(e) => setTipo((e.target.value || null) as TipoChave | null)}>
            <NativeSelectOption value="">Escolha</NativeSelectOption>
            {Object.entries(TIPOS_CHAVE).map(([k, nome]) => <NativeSelectOption key={k} value={k}>{nome}</NativeSelectOption>)}
          </NativeSelect>
        )}</Campo>
        <Campo rotulo="Nome do titular">{(i) => <Input id={i} maxLength={100} {...campo("titularPix")} />}</Campo>
      </section>
      <section className="grid gap-4">
        <h2 className="text-xl font-bold">Venda</h2>
        <Campo rotulo="Prazo do fiado, em dias" dica="É a data sugerida em cada venda. Com 0, nenhuma data vem preenchida.">{(i) => <Input id={i} inputMode="numeric" maxLength={3} className="text-right font-semibold" {...campo("prazo")} />}</Campo>
        <div className="grid gap-1.5">
          <p id="formas" className="font-medium">Formas de pagamento aceitas</p>
          <ToggleGroup type="multiple" spacing={2} variant="outline" value={formas} onValueChange={(v) => setFormas(v)} className="w-full flex-wrap" aria-labelledby="formas">
            {[...FORMAS_PADRAO, ...proprias].map((k) => <ToggleGroupItem key={k} value={k} className={ESTILO_FORMA}>{nomeForma(k)}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <Campo rotulo="Criar outra forma" dica="O valor conta como recebido na hora. Para tirar uma forma criada, desmarque e salve; as vendas antigas não mudam.">{(i) => (
          <div className="flex gap-2">
            <Input id={i} maxLength={40} placeholder="Ex.: Permuta, Vale" value={novaForma} onChange={(e) => setNovaForma(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); criarForma(); } }} />
            <Button type="button" variant="secondary" onClick={criarForma}>Criar</Button>
          </div>
        )}</Campo>
      </section>
      <section className="grid gap-4">
        <h2 className="text-xl font-bold">Página de pedidos</h2>
        <Campo rotulo="Receber pedidos pela internet" dica="Quem tiver o link vê os produtos à venda com foto e preço, monta o carrinho e envia. O estoque e o custo não aparecem. Vale depois de salvar.">{(i) => <Switch id={i} checked={lojaAtiva} onCheckedChange={setLojaAtiva} />}</Campo>
        {atual.lojaAtiva && <LinkDaLoja nome={atual.nome} />}
      </section>
      <AvisosNoCelular />
      <Button size="lg" disabled={gravando}>Salvar configurações</Button>
    </form>
  );
}

function LinkDaLoja({ nome }: { nome: string }) {
  const link = `${location.origin}/loja`;
  async function mandar() {
    if (navigator.share) {
      try {
        return await navigator.share({ title: nome, text: "Monte seu pedido por aqui:", url: link });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(link).then(() => toast.success("Link copiado."), () => toast.error("Não foi possível copiar."));
  }
  return (
    <div className="grid gap-2 rounded-lg bg-card p-4">
      <a href="/loja" target="_blank" rel="noreferrer" className="font-medium break-all text-primary underline underline-offset-4">{link}</a>
      <Button type="button" variant="secondary" onClick={mandar}><Share2 /> Mandar link</Button>
    </div>
  );
}
