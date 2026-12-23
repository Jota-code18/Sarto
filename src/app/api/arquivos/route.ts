import { abrirArquivo, apagarArquivo, bancoLigado, guardarArquivo } from "@/lib/banco";
import { mesmaOrigem } from "@/lib/protecao";
import { LIMITE_POR_PEDIDO, MIME, tipoReal } from "@/lib/tipoArquivo";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";
import { caminho, caminhoNovo, PASTAS, recusa } from "./pastas";

export const dynamic = "force-dynamic";
// 15 MB numa internet de celular demoram mais que um pedido comum
export const maxDuration = 300;

/** PDF, foto e .docx no bucket privado. O tipo é conferido pelo conteúdo, não pelo nome. Acima de 4 MB, ver direto/route.ts. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  if (Number(req.headers.get("content-length") ?? 0) > LIMITE_POR_PEDIDO + 4096) return recusa(413, "Arquivo acima de 4 MB");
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
  if (f.size > LIMITE_POR_PEDIDO) return recusa(413, "Arquivo acima de 4 MB");
  const bytes = new Uint8Array(await f.arrayBuffer());
  const t = tipoReal(bytes);
  if (!t) return recusa(415, "O conteúdo não é PDF, imagem nem .docx");
  const k = caminhoNovo(pasta, t);
  try {
    await guardarArquivo(k, bytes, MIME[t]);
  } catch {
    return recusa(502, "Não consegui guardar o arquivo");
  }
  return Response.json({ chave: `nuvem:${k}` });
}

/** Devolve o arquivo com o tipo conferido de novo; nunca como página. Vai em partes: resposta inteira para em 4,5 MB na Vercel. */
export async function GET(req: Request) {
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  const c = caminho(new URL(req.url).searchParams.get("k"));
  if (!c) return recusa(400, "Pedido inválido");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  // a pasta é a coleção: quem não lê a coleção não baixa o arquivo
  if (!pode(quem, c.split("/")[0], false)) return semPermissao();
  let arquivo: Awaited<ReturnType<typeof abrirArquivo>>;
  try {
    arquivo = await abrirArquivo(c);
  } catch {
    return recusa(404, "Arquivo não encontrado");
  }
  const t = tipoReal(arquivo.comeco);
  return new Response(arquivo.corpo, {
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
