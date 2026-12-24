import type { Tipo } from "@/lib/tipoArquivo";

// a pasta é a coleção dona do arquivo: quem não lê a coleção não baixa (documentos de RH ficam em "fichas")
export const PASTAS: Record<string, string> = {
  cert: "dossies",
  foto: "captacoes",
  modelo: "modelos",
  doc: "fichas",
  contrato: "contratos",
  venda: "vendas",
  captdoc: "captacoes",
  conta: "contasPagar",
  // documentos das partes e do contrato, guardados no painel em vez do Drive
  documento: "documentos",
  // documentos do cliente e comprovante da reserva num lançamento
  reserva: "reservas",
  // comprovante de envio da notificação e acordo assinado de um caso de despejo
  despejo: "despejos",
};
export const EXT: Record<Tipo, string> = { pdf: "pdf", jpeg: "jpg", png: "png", webp: "webp", gif: "gif", heic: "heic", docx: "docx" };
const CHAVE = /^nuvem:(dossies|captacoes|modelos|fichas|contratos|vendas|contasPagar|documentos|reservas|despejos)\/[a-z0-9]{6,14}\.(pdf|jpg|png|webp|gif|heic|docx)$/;

export const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
export const caminho = (k: unknown) => (typeof k === "string" && CHAVE.test(k) ? k.slice("nuvem:".length) : null);
/** nome aleatório e longo: o caminho não se adivinha */
export const caminhoNovo = (pasta: string, t: Tipo) => `${PASTAS[pasta]}/${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}.${EXT[t]}`;
