import { apagarArquivo, bancoLigado, guardarArquivo, lerArquivo } from "@/lib/banco";
import { mesmaOrigem } from "@/lib/protecao";
import { MIME, type Tipo, tipoReal } from "@/lib/tipoArquivo";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// a Vercel recebe até 4,5 MB por pedido; foto chega reduzida e certidão costuma ter menos de 1 MB
const LIMITE = 4 * 1024 * 1024;
// a pasta é a coleção dona do arquivo: quem não lê a coleção não baixa (documentos de RH ficam em "fichas")
const PASTAS: Record<string, string> = {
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
const EXT: Record<Tipo, string> = { pdf: "pdf", jpeg: "jpg", png: "png", webp: "webp", gif: "gif", heic: "heic", docx: "docx" };
const CHAVE = /^nuvem:(dossies|captacoes|modelos|fichas|contratos|vendas|contasPagar|documentos|reservas|despejos)\/[a-z0-9]{6,14}\.(pdf|jpg|png|webp|gif|heic|docx)$/;
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
const caminho = (k: string | null) => (k && CHAVE.test(k) ? k.slice("nuvem:".length) : null);

/** PDF, foto e .docx no bucket privado. O tipo é conferido pelo conteúdo, não pelo nome. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  if (Number(req.headers.get("content-length") ?? 0) > LIMITE + 4096) return recusa(413, "Arquivo acima de 4 MB");
  let f: FormDataEntryValue | null;
  let pasta: FormDataEntryValue | null;
  try {
    const form = await req.formData();
    f = form.get("arquivo");
    pasta = form.get("pasta");
  } catch {
    return recusa(400, "Pedido inválido");
  }
  if (!(f instanceof Blob) || typeof pasta !== "string" || !PASTAS[pasta]) return recusa(400, "Pedido inválido");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, PASTAS[pasta], true)) return semPermissao();
  if (f.size > LIMITE) return recusa(413, "Arquivo acima de 4 MB");
  const bytes = new Uint8Array(await f.arrayBuffer());
  const t = tipoReal(bytes);
  if (!t) return recusa(415, "O conteúdo não é PDF, imagem nem .docx");
  // nome aleatório e longo: o caminho não se adivinha
  const k = `${PASTAS[pasta]}/${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}.${EXT[t]}`;
  try {
    await guardarArquivo(k, bytes, MIME[t]);
  } catch {
    return recusa(502, "Não consegui guardar o arquivo");
  }
  return Response.json({ chave: `nuvem:${k}` });
}

/** Devolve o arquivo com o tipo conferido de novo; nunca como página */
export async function GET(req: Request) {
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  const c = caminho(new URL(req.url).searchParams.get("k"));
  if (!c) return recusa(400, "Pedido inválido");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  // a pasta é a coleção: quem não lê a coleção não baixa o arquivo
  if (!pode(quem, c.split("/")[0], false)) return semPermissao();
  let bytes: Uint8Array;
  try {
    bytes = await lerArquivo(c);
  } catch {
    return recusa(404, "Arquivo não encontrado");
  }
  const t = tipoReal(bytes);
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": t ? MIME[t] : "application/octet-stream",
      "Content-Disposition": `attachment; filename="${c.split("/").pop()}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}

export async function DELETE(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  const c = caminho(new URL(req.url).searchParams.get("k"));
  if (!c) return recusa(400, "Pedido inválido");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, c.split("/")[0], true)) return semPermissao();
  try {
    await apagarArquivo(c);
  } catch {
    return recusa(502, "Não consegui apagar o arquivo");
  }
  return Response.json({ ok: true });
}
