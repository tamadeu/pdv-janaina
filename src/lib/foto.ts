const LADO = 800;

/** Reduz a foto da câmera (vários MB) para um JPEG de poucas dezenas de KB. */
export async function reduzirFoto(arquivo: Blob): Promise<ArrayBuffer> {
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(imagem.width * escala));
  tela.height = Math.max(1, Math.round(imagem.height * escala));
  const ctx = tela.getContext("2d")!;
  // JPEG não tem transparência; sem isto, PNG recortado sairia com fundo preto.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, tela.width, tela.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  const jpeg = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.8));
  if (!jpeg) throw new Error("O navegador não converteu a foto.");
  return jpeg.arrayBuffer();
}
