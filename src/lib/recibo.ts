import { nomeForma, nomeParcela, type Cliente, type Configuracao, type Item, type Pagamento, type ParcelaAberta, type Venda } from "./dominio";
import { db } from "./db-local";
import { codigoPix, matrizQr } from "./pix";
import { dataCurta, dataHora, qtd, reais } from "./formato";

export type Recibo = { venda: Venda; itens: Item[]; pagamentos: Pagamento[]; cliente: Cliente | null; fiado: number; parcelas: ParcelaAberta[] };

const nomeDaForma = (p: Pagamento) => {
  const nome = nomeForma(p.forma);
  return (p.forma === "pix" || nome === p.forma ? nome : nome.toLowerCase()) + (p.bomPara ? ` para ${dataCurta(p.bomPara)}` : "");
};

/** O que o Pix cobra agora: a próxima parcela em aberto ou, sem parcelas, tudo. */
export function proximaCobranca({ fiado, parcelas }: Pick<Recibo, "fiado" | "parcelas">) {
  const p = parcelas.length > 1 ? parcelas.find((x) => x.aberto > 0) : undefined;
  return p ? { valor: p.aberto, parcela: nomeParcela(p) } : { valor: fiado, parcela: null };
}

/** Parte desta venda quitada por recebimentos avulsos, inclusive crédito que o cliente já tinha. */
export const abatidoPorAvulsos = ({ venda, pagamentos, fiado }: Recibo) =>
  venda.totalCentavos - pagamentos.reduce((s, p) => s + p.valorCentavos, 0) - fiado;

/** O que o recibo usa das configurações. */
export type Negocio = Pick<Configuracao, "nome" | "documento" | "telefone" | "chavePix" | "tipoChavePix" | "titularPix" | "mensagem" | "logoId">;
export const linhaPix = (chave: string, titular: string | null) => `Pix para pagar: ${chave}${titular ? ` (${titular})` : ""}`;

export function textoDoRecibo({ venda, itens, pagamentos, cliente, fiado, parcelas }: Recibo, negocio: Negocio) {
  return [
    `*${negocio.nome}*`,
    `*Pedido nº ${venda.numero}*`,
    dataHora(venda.criadoEm),
    cliente && [cliente.nome, cliente.propriedade].filter(Boolean).join(", "),
    "",
    ...itens.map((i) => `${qtd(i.quantidade, i.unidade)} ${i.nome}: ${reais(i.totalCentavos)}`),
    "",
    venda.descontoCentavos > 0 && `Desconto: ${reais(venda.descontoCentavos)}`,
    `*Total: ${reais(venda.totalCentavos)}*`,
    ...pagamentos.map((p) => `Pago em ${nomeDaForma(p)}: ${reais(p.valorCentavos)}`),
    fiado > 0 && `*A pagar: ${reais(fiado)}*${parcelas.length === 1 && parcelas[0].vencimento ? ` até ${dataCurta(parcelas[0].vencimento)}` : ""}`,
    ...(parcelas.length > 1 ? parcelas.map((p) => `${nomeParcela(p)}${p.vencimento ? `, ${dataCurta(p.vencimento)}` : ""}: ${p.aberto ? reais(p.aberto) : "paga"}`) : []),
    fiado > 0 && negocio.chavePix && linhaPix(negocio.chavePix, negocio.titularPix),
    negocio.mensagem && `\n${negocio.mensagem}`,
  ].filter((l) => typeof l === "string").join("\n");
}

const COR = { fundo: "#e8edf5", papel: "#ffffff", tinta: "#141d47", suave: "#4b5677", linha: "#b9c4da", azul: "#22338f", numero: "#b01e2e", rosa: "#fbd0db", rosaTinta: "#7a1035" };
const LARGURA = 1080;
const BORDA = 48;
const MARGEM = BORDA + 52;
const DIREITA = LARGURA - MARGEM;
const LOGO = 150;
const TEXTO = "Barlow";
const PLACA = "Barlow Semi Condensed";

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number) {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.split(/\s+/)) {
    let resto = palavra;
    const junto = atual ? `${atual} ${resto}` : resto;
    if (ctx.measureText(junto).width <= largura) {
      atual = junto;
      continue;
    }
    if (atual) linhas.push(atual);
    // Palavra maior que a linha inteira: corta no meio em vez de vazar do papel.
    while (ctx.measureText(resto).width > largura) {
      let n = resto.length - 1;
      while (n > 1 && ctx.measureText(resto.slice(0, n)).width > largura) n--;
      linhas.push(resto.slice(0, n));
      resto = resto.slice(n);
    }
    atual = resto;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

/** Percorre o recibo de cima a baixo. Roda duas vezes: uma para medir a altura, outra para valer. */
function desenhar(ctx: CanvasRenderingContext2D, recibo: Recibo, negocio: Negocio, logo: ImageBitmap | null, folhas: { y: number; altura: number; cor: string }[]) {
  const { venda, itens, pagamentos, cliente, fiado, parcelas } = recibo;
  ctx.fillStyle = COR.fundo;
  ctx.fillRect(0, 0, LARGURA, ctx.canvas.height);
  for (const f of folhas) {
    ctx.fillStyle = f.cor;
    ctx.fillRect(BORDA, f.y, LARGURA - 2 * BORDA, f.altura);
    ctx.fillStyle = COR.fundo;
    for (let x = BORDA + 24; x < LARGURA - BORDA; x += 48) {
      ctx.beginPath();
      ctx.arc(x, f.y, 15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let y = 0;
  const fonte = (tamanho: number, peso = 400, familia = TEXTO) => (ctx.font = `${peso} ${tamanho}px "${familia}", sans-serif`);
  const esquerda = (texto: string, cor = COR.tinta) => { ctx.textAlign = "left"; ctx.fillStyle = cor; ctx.fillText(texto, MARGEM, y); };
  const direita = (texto: string, cor = COR.tinta) => { ctx.textAlign = "right"; ctx.fillStyle = cor; ctx.fillText(texto, DIREITA, y); };
  const paragrafo = (texto: string, altura: number, largura = DIREITA - MARGEM, cor = COR.tinta) => {
    for (const linha of quebrar(ctx, texto, largura)) { y += altura; esquerda(linha, cor); }
  };
  const regua = () => { ctx.fillStyle = COR.linha; ctx.fillRect(MARGEM, y, DIREITA - MARGEM, 3); };
  const par = (nome: string, valor: string) => { y += 56; fonte(42); esquerda(nome); direita(valor); };

  y = 100;
  fonte(46, 700, PLACA);
  const pedido = `Pedido nº ${venda.numero}`;
  direita(pedido, COR.numero);
  const recuo = logo ? LOGO + 32 : 0;
  const livreNoTopo = DIREITA - MARGEM - ctx.measureText(pedido).width - 40 - recuo;
  if (logo) {
    ctx.fillStyle = COR.papel;
    ctx.beginPath();
    ctx.roundRect(MARGEM, BORDA, LOGO, LOGO, 16);
    ctx.fill();
    const dentro = LOGO - 16;
    const escala = Math.min(dentro / logo.width, dentro / logo.height);
    const [w, h] = [logo.width * escala, logo.height * escala];
    ctx.drawImage(logo, MARGEM + (LOGO - w) / 2, BORDA + (LOGO - h) / 2, w, h);
  }
  y = 36;
  fonte(60, 700, PLACA);
  for (const linha of quebrar(ctx, negocio.nome, livreNoTopo)) {
    y += 64;
    ctx.textAlign = "left";
    ctx.fillStyle = COR.azul;
    ctx.fillText(linha, MARGEM + recuo, y);
  }
  fonte(36);
  for (const dado of [negocio.telefone, negocio.documento])
    for (const linha of dado ? quebrar(ctx, dado, DIREITA - MARGEM - recuo) : []) {
      y += 46;
      ctx.textAlign = "left";
      ctx.fillStyle = COR.suave;
      ctx.fillText(linha, MARGEM + recuo, y);
    }

  const papel = Math.max(y, logo ? BORDA + LOGO : 0) + 40;
  y = papel + 44;
  fonte(62, 700, PLACA);
  paragrafo(cliente?.nome ?? "Sem cliente", 68);
  if (cliente?.propriedade) { fonte(44); paragrafo(cliente.propriedade, 56); }
  y += 58;
  fonte(42);
  esquerda(dataHora(venda.criadoEm), COR.suave);
  y += 40;
  regua();
  for (const i of itens) {
    y += 12;
    const inicio = y;
    fonte(44, 600);
    const valor = reais(i.totalCentavos);
    const livre = DIREITA - MARGEM - ctx.measureText(valor).width - 40;
    y = inicio + 54;
    direita(valor);
    y = inicio;
    fonte(44, 500);
    paragrafo(i.nome, 54, livre);
    y += 52;
    fonte(40);
    esquerda(`${qtd(i.quantidade, i.unidade)} a ${reais(i.precoCentavos)}`, COR.suave);
    y += 28;
    regua();
  }
  if (venda.descontoCentavos > 0) { y += 12; par("Desconto", `− ${reais(venda.descontoCentavos)}`); }
  y += 106;
  fonte(50, 600);
  esquerda("Total");
  fonte(96, 700, PLACA);
  direita(reais(venda.totalCentavos));
  if (pagamentos.length) y += 12;
  for (const p of pagamentos) par(`Pago em ${nomeDaForma(p)}`, reais(p.valorCentavos));
  const abatido = abatidoPorAvulsos(recibo);
  if (abatido > 0) par("Outros pagamentos", reais(abatido));
  if (venda.observacao) {
    y += 20;
    fonte(40);
    for (const linha of venda.observacao.split("\n")) paragrafo(linha, 52, undefined, COR.suave);
  }
  y += 52;
  const novas = [{ y: papel, altura: y - papel, cor: COR.papel }];

  if (fiado > 0) {
    y += 36;
    const topo = y;
    y += 106;
    fonte(50, 600);
    esquerda("Falta pagar", COR.rosaTinta);
    fonte(80, 700, PLACA);
    direita(reais(fiado), COR.rosaTinta);
    if (parcelas.length > 1) {
      y += 16;
      for (const p of parcelas) {
        y += 54;
        fonte(42);
        esquerda(`${p.numero ? `${p.numero}ª` : "Cheque devolvido,"}${p.vencimento ? ` até ${dataCurta(p.vencimento)}` : ", sem data"}`, COR.rosaTinta);
        fonte(42, 600);
        direita(p.aberto ? reais(p.aberto) : "paga", COR.rosaTinta);
      }
    } else if (parcelas[0]?.vencimento) { y += 56; fonte(42); esquerda(`até ${dataCurta(parcelas[0].vencimento)}`, COR.rosaTinta); }
    if (negocio.chavePix) {
      y += 24;
      fonte(42, 600);
      paragrafo(`Pix: ${negocio.chavePix}`, 54, undefined, COR.rosaTinta);
      if (negocio.titularPix) { fonte(38); paragrafo(negocio.titularPix, 48, undefined, COR.rosaTinta); }
      const cobranca = proximaCobranca(recibo);
      const codigo = codigoPix(negocio, cobranca.valor, venda.numero);
      if (codigo) {
        const { lado, escuro } = matrizQr(codigo);
        // Módulo inteiro em pixels, com a margem branca de 4 módulos que os leitores exigem.
        const modulo = Math.floor(560 / (lado + 8));
        const quadro = modulo * (lado + 8);
        const x = Math.round((LARGURA - quadro) / 2);
        y += 36;
        ctx.fillStyle = COR.papel;
        ctx.fillRect(x, y, quadro, quadro);
        ctx.fillStyle = "#000000";
        for (let l = 0; l < lado; l++)
          for (let c = 0; c < lado; c++)
            if (escuro(l, c)) ctx.fillRect(x + (c + 4) * modulo, y + (l + 4) * modulo, modulo, modulo);
        y += quadro + 50;
        fonte(38);
        ctx.textAlign = "center";
        ctx.fillStyle = COR.rosaTinta;
        ctx.fillText(`QR Code do Pix${cobranca.parcela ? ` (${cobranca.parcela})` : ""}, já com ${reais(cobranca.valor)}`, LARGURA / 2, y);
      }
    }
    y += 48;
    novas.push({ y: topo, altura: y - topo, cor: COR.rosa });
  }
  if (negocio.mensagem) {
    y += 24;
    fonte(40, 500);
    for (const linha of negocio.mensagem.split("\n")) paragrafo(linha, 52);
  }
  y += 62;
  fonte(32);
  esquerda("Este recibo não é nota fiscal.", COR.suave);
  return { altura: Math.ceil(y + 44), folhas: novas };
}

type Imagem = { bytes: Uint8Array<ArrayBuffer>; largura: number; altura: number };

async function lerLogo(id: string | null) {
  const imagem = id ? await db.imagens.get(id) : undefined;
  return imagem ? createImageBitmap(new Blob([imagem.bytes], { type: "image/jpeg" })) : null;
}

async function imagemDoRecibo(recibo: Recibo, negocio: Negocio): Promise<Imagem> {
  await Promise.all([`400 40px "${TEXTO}"`, `500 40px "${TEXTO}"`, `600 40px "${TEXTO}"`, `700 40px "${PLACA}"`].map((f) => document.fonts.load(f, "Rçã 0º")));
  const logo = await lerLogo(negocio.logoId);
  const tela = document.createElement("canvas");
  tela.width = LARGURA;
  tela.height = 1;
  const { altura, folhas } = desenhar(tela.getContext("2d")!, recibo, negocio, logo, []);
  tela.height = altura;
  desenhar(tela.getContext("2d")!, recibo, negocio, logo, folhas);
  logo?.close();
  const jpeg = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.92));
  if (!jpeg) throw new Error("O navegador não gerou a imagem.");
  return { bytes: new Uint8Array(await jpeg.arrayBuffer()), largura: LARGURA, altura };
}

/** PDF de uma página, do tamanho do recibo, com o JPEG dentro. */
export function pdfComImagem({ bytes, largura, altura }: Imagem): Blob {
  const w = 420;
  const h = Math.round((altura / largura) * w * 100) / 100;
  const conteudo = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  const codificar = new TextEncoder();
  const partes: Uint8Array<ArrayBuffer>[] = [];
  const posicoes: number[] = [];
  let tamanho = 0;
  const por = (p: string | Uint8Array<ArrayBuffer>) => {
    const b = typeof p === "string" ? codificar.encode(p) : p;
    partes.push(b);
    tamanho += b.length;
  };
  const objeto = (...corpo: (string | Uint8Array<ArrayBuffer>)[]) => {
    posicoes.push(tamanho);
    por(`${posicoes.length} 0 obj\n`);
    corpo.forEach(por);
    por("\nendobj\n");
  };
  por("%PDF-1.4\n");
  objeto("<< /Type /Catalog /Pages 2 0 R >>");
  objeto("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  objeto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`);
  objeto(`<< /Type /XObject /Subtype /Image /Width ${largura} /Height ${altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`, bytes, "\nendstream");
  objeto(`<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
  const xref = tamanho;
  por(`xref\n0 ${posicoes.length + 1}\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}`);
  por(`trailer\n<< /Size ${posicoes.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(partes, { type: "application/pdf" });
}

/** Abre o compartilhar do celular com o arquivo; onde isso não existe, baixa. */
export async function mandarRecibo(recibo: Recibo, negocio: Negocio, formato: "jpg" | "pdf"): Promise<"enviado" | "baixado" | "desistiu"> {
  const imagem = await imagemDoRecibo(recibo, negocio);
  const blob = formato === "pdf" ? pdfComImagem(imagem) : new Blob([imagem.bytes], { type: "image/jpeg" });
  const cliente = recibo.cliente?.nome.replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 60);
  const arquivo = new File([blob], `${["Recibo", recibo.venda.numero, cliente].filter(Boolean).join(" ")}.${formato}`, { type: blob.type });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      return "enviado";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "desistiu";
    }
  }
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement("a");
  link.href = url;
  link.download = arquivo.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "baixado";
}
