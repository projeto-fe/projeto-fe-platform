const LADO_MAXIMO = 2200;
const ACIMA_DE = 1024 * 1024;

/**
 * Foto de celular passa fácil de 4 MB. Reduz no navegador antes do envio o
 * arquivo do campo `arquivo`, mantendo o texto do termo legível. PDF e o que o
 * navegador não souber abrir seguem como estão, e o servidor decide.
 */
export async function comArquivoReduzido(dados: FormData): Promise<FormData> {
  const arquivo = dados.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size <= ACIMA_DE || !arquivo.type.startsWith("image/")) {
    return dados;
  }

  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(imagem.width * escala);
    tela.height = Math.round(imagem.height * escala);
    tela.getContext("2d")!.drawImage(imagem, 0, 0, tela.width, tela.height);
    const reduzida = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.85));
    if (reduzida && reduzida.size < arquivo.size) {
      dados.set("arquivo", new File([reduzida], "termo.jpg", { type: "image/jpeg" }));
    }
  } catch {
    // segue com o original
  }
  return dados;
}
