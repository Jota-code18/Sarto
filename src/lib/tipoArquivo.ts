/**
 * O tipo de um arquivo vem do conteúdo, não do nome: um "contrato.pdf" pode ser uma página
 * com script. Só os formatos que o painel usa passam.
 */
export type Tipo = "pdf" | "jpeg" | "png" | "webp" | "gif" | "heic" | "docx";

const comeca = (b: Uint8Array, sinal: number[], de = 0) => sinal.every((x, i) => b[de + i] === x);
const texto = (b: Uint8Array, de: number, n: number) => String.fromCharCode(...b.slice(de, de + n));

export function tipoReal(b: Uint8Array): Tipo | null {
  if (texto(b, 0, 5) === "%PDF-") return "pdf";
  if (comeca(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (comeca(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (texto(b, 0, 4) === "RIFF" && texto(b, 8, 4) === "WEBP") return "webp";
  if (texto(b, 0, 4) === "GIF8") return "gif";
  if (texto(b, 4, 4) === "ftyp" && /^(heic|heix|mif1|msf1|hevc)$/.test(texto(b, 8, 4))) return "heic";
  // .docx é um zip com a pasta word/ dentro
  if (comeca(b, [0x50, 0x4b, 0x03, 0x04]) && texto(b, 0, Math.min(b.length, COMECO)).includes("word/")) return "docx";
  return null;
}

export const MIME: Record<Tipo, string> = {
  pdf: "application/pdf",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** O maior arquivo que o painel guarda; o bucket "documentos" recusa acima disso (migração 0002) */
export const LIMITE_MB = 15;
export const LIMITE_ARQUIVO = LIMITE_MB * 1024 * 1024;
/** A Vercel recebe até 4,5 MB por pedido, com folga para o resto do formulário. Acima disso, o arquivo vai direto ao bucket. */
export const LIMITE_POR_PEDIDO = 4 * 1024 * 1024;
/** Quanto do começo do arquivo basta para saber o tipo */
export const COMECO = 4096;

/** Confere tamanho e conteúdo. Devolve o motivo da recusa, ou null se o arquivo serve. */
export function recusa(b: Uint8Array, tamanho: number, aceitos: Tipo[]): string | null {
  if (tamanho > LIMITE_ARQUIVO) return `Arquivo acima de ${LIMITE_MB} MB`;
  const t = tipoReal(b);
  if (!t || !aceitos.includes(t)) return `O conteúdo não é ${aceitos.map((x) => x.toUpperCase()).join(" nem ")}, mesmo que o nome diga`;
  return null;
}
