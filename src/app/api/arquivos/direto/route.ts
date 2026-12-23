import { apagarArquivo, bancoLigado, enderecoDeEnvio, lerComeco } from "@/lib/banco";
import { mesmaOrigem } from "@/lib/protecao";
import { LIMITE_ARQUIVO, LIMITE_MB, MIME, type Tipo, tipoReal } from "@/lib/tipoArquivo";
import { naoEntrou, pode, quemPede, semPermissao } from "../../quem";
import { caminho, caminhoNovo, EXT, PASTAS, recusa } from "../pastas";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Arquivo acima do que a Vercel recebe por pedido (4,5 MB): o navegador manda direto para o bucket, num
 * endereço que só serve para um arquivo novo. POST confere a permissão e dá o endereço; PATCH confere o
 * conteúdo do que chegou e apaga o que não serve. Só depois disso a tela grava a chave.
 */
async function ler(req: Request): Promise<Record<string, unknown> | null> {
  const texto = await req.text();
  if (texto.length > 1024) return null;
  try {
    const j = JSON.parse(texto);
    return j && typeof j === "object" && !Array.isArray(j) ? j : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  const j = await ler(req);
  const pasta = j?.pasta;
  const tipo = j?.tipo;
  const tamanho = j?.tamanho;
  if (typeof pasta !== "string" || !Object.hasOwn(PASTAS, pasta) || typeof tipo !== "string" || !Object.hasOwn(MIME, tipo)) return recusa(400, "Pedido inválido");
  if (!Number.isInteger(tamanho) || (tamanho as number) <= 0) return recusa(400, "Pedido inválido");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, PASTAS[pasta], true)) return semPermissao();
  if ((tamanho as number) > LIMITE_ARQUIVO) return recusa(413, `Arquivo acima de ${LIMITE_MB} MB`);
  const k = caminhoNovo(pasta, tipo as Tipo);
  try {
    return Response.json({ chave: `nuvem:${k}`, envio: await enderecoDeEnvio(k) });
  } catch {
    return recusa(502, "Não consegui guardar o arquivo");
  }
}

export async function PATCH(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  const c = caminho((await ler(req))?.chave);
  if (!c) return recusa(400, "Pedido inválido");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, c.split("/")[0], true)) return semPermissao();
  let chegou: { bytes: Uint8Array; tamanho: number };
  try {
    chegou = await lerComeco(c);
  } catch {
    return recusa(502, "Não consegui conferir o arquivo");
  }
  const t = tipoReal(chegou.bytes);
  const grande = chegou.tamanho > LIMITE_ARQUIVO;
  // o conteúdo tem de ser o do tipo pedido: um .pdf com página dentro sai do bucket na hora
  if (!t || EXT[t] !== c.split(".").pop() || grande) {
    await apagarArquivo(c).catch(() => undefined);
    return grande ? recusa(413, `Arquivo acima de ${LIMITE_MB} MB`) : recusa(415, "O conteúdo não é PDF, imagem nem .docx");
  }
  return Response.json({ chave: `nuvem:${c}` });
}
