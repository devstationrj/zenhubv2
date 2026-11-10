// Identificacao de arquivos compartilhada por uploads e importacoes.
const ASSINATURAS = [
  { ext: "png", confere: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", confere: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", confere: (b) => b.length > 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("latin1")) },
  {
    ext: "webp",
    confere: (b) => b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
];

/** { ext } se o conteudo e mesmo uma imagem aceita; { erro } se nao. */
export function conferirImagem(buffer) {
  if (!buffer?.length) return { erro: "O arquivo enviado está vazio." };
  const achada = ASSINATURAS.find((a) => a.confere(buffer));
  return achada ? { ext: achada.ext } : { erro: "Envie uma imagem PNG, JPEG, GIF ou WebP." };
}

/** O tipo dos anexos já validados e gravados com extensão escolhida pelo servidor. */
export function ehVideo(arquivo) {
  return /\.(?:mp4|mov|webm)$/i.test(String(arquivo ?? ""));
}

// Extensoes aceitas como "arquivo" (pelo nome, ja que nao tem assinatura confiavel). Nada que o navegador execute.
const EXTENSOES_DE_ARQUIVO = new Set(["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "zip", "rar", "mp3", "wav", "m4a", "psd", "ai", "srt", "key", "numbers", "pages", "odt", "ods"]);

/** Descobre o tipo pelos primeiros bytes (e, para arquivo, pela extensao do nome). */
export function tipoDoAnexo(cabeca, nome) {
  const img = conferirImagem(cabeca);
  if (!img.erro) return { tipo: "imagem", ext: img.ext };
  const b = cabeca;
  const ftyp = b.length > 12 && b.subarray(4, 8).toString("latin1") === "ftyp";
  if (ftyp) {
    const marca = b.subarray(8, 12).toString("latin1");
    if (/^qt/.test(marca)) return { tipo: "video", ext: "mov" };
    // O mesmo contêiner também guarda AVIF, HEIC e áudio; não são vídeos MP4.
    if (/^(?:isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)$/.test(marca)) return { tipo: "video", ext: "mp4" };
  }
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { tipo: "video", ext: "webm" };
  const ext = String(nome ?? "").split(".").pop().toLowerCase();
  if (b.length > 4 && b.subarray(0, 4).toString("latin1") === "%PDF") return { tipo: "arquivo", ext: "pdf" };
  if (EXTENSOES_DE_ARQUIVO.has(ext)) return { tipo: "arquivo", ext };
  return { erro: "Esse tipo de arquivo não entra no chat. Mande foto, vídeo (MP4, MOV, WebM), PDF, documento, planilha, apresentação ou ZIP." };
}
