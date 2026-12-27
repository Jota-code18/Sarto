"use client";
import { createStore, del, get, keys, set } from "idb-keyval";
import { arquivosDe } from "./anexos";
import { novoId } from "./formato";
import { COMECO, LIMITE_ARQUIVO, LIMITE_MB, LIMITE_POR_PEDIDO, MIME, recusa, type Tipo, tipoReal } from "./tipoArquivo";
import type { Anexos } from "./tipos";

/**
 * Arquivos (PDF, fotos, .docx). Com o banco da Sarto ligado, vão para o bucket privado e a chave
 * começa com "nuvem:". Sem o banco, ficam no IndexedDB deste navegador, como antes.
 */
const loja = () => createStore("sarto-arquivos", "arquivos");
const NUVEM = "nuvem:";
const PASTAS = ["cert", "foto", "modelo", "doc", "contrato", "venda", "captdoc", "conta", "documento", "reserva", "despejo"];

const GRANDE = `Arquivo acima de ${LIMITE_MB} MB. Reduza o PDF ou mande uma foto menor e tente de novo.`;
const NAO_GUARDOU = "Não consegui guardar o arquivo. Tente de novo.";
const cabeca = async (b: Blob) => new Uint8Array(await b.slice(0, COMECO).arrayBuffer());

/** Sobe para o banco. Devolve null quando o banco está desligado; erro de verdade vira exceção. */
async function enviar(b: Blob, prefixo: string) {
  if (!PASTAS.includes(prefixo)) return null;
  if (b.size > LIMITE_ARQUIVO) throw new Error(GRANDE);
  if (b.size > LIMITE_POR_PEDIDO) return enviarDireto(b, prefixo);
  const form = new FormData();
  form.set("arquivo", b);
  form.set("pasta", prefixo);
  const r = await fetch("/api/arquivos", { method: "POST", body: form });
  if (r.status === 503 || r.status === 404) return null;
  const j = (await r.json().catch(() => ({}))) as { chave?: string; erro?: string };
  if (r.status === 413) throw new Error(GRANDE);
  if (!r.ok || !j.chave) throw new Error(j.erro ?? NAO_GUARDOU);
  return j.chave;
}

/**
 * Arquivo que não cabe num pedido à Vercel: pede o endereço, manda direto ao bucket e o servidor confere o
 * que chegou. A chave só vale depois da conferência; se algo falhar no meio, o que subiu é apagado.
 */
async function enviarDireto(b: Blob, pasta: string) {
  const tipo = tipoReal(await cabeca(b));
  if (!tipo) throw new Error("O conteúdo não é PDF, imagem nem .docx");
  const pedir = (method: string, corpo: object) => fetch("/api/arquivos/direto", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const lerResposta = async (r: Response) => (await r.json().catch(() => ({}))) as { chave?: string; envio?: string; erro?: string };
  const p = await pedir("POST", { pasta, tipo, tamanho: b.size });
  if (p.status === 503 || p.status === 404) return null;
  const { chave, envio, erro } = await lerResposta(p);
  if (!p.ok || !chave || !envio) throw new Error(erro ?? NAO_GUARDOU);
  try {
    const subiu = await fetch(envio, { method: "PUT", headers: { "Content-Type": MIME[tipo] }, body: b });
    if (!subiu.ok) throw new Error(subiu.status === 413 ? GRANDE : NAO_GUARDOU);
    const conferido = await pedir("PATCH", { chave });
    if (!conferido.ok) throw new Error((await lerResposta(conferido)).erro ?? NAO_GUARDOU);
  } catch (e) {
    void apagar(chave).catch(() => undefined);
    // queda de internet chega como TypeError, em inglês
    throw e instanceof TypeError ? new Error(NAO_GUARDOU) : e;
  }
  return chave;
}

/** Foto do celular passa de 4 MB fácil: chega reduzida, que sobe rápido e abre rápido. PDF e .docx vão como estão. */
async function caber(b: Blob): Promise<Blob> {
  if (b.size <= LIMITE_POR_PEDIDO || !/^image\/(jpeg|png|webp)$/.test(b.type)) return b;
  return reduzirFoto(b).catch(() => b);
}

/**
 * Enquanto um arquivo sobe, fechar ou recarregar a aba pergunta antes: o envio pela metade se perde.
 * (Trocar de app no celular não fecha a aba; o envio continua.)
 */
let subindo = 0;
const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
function comecouEnvio() {
  if (subindo++ === 0 && typeof window !== "undefined") window.addEventListener("beforeunload", segurar);
}
function terminouEnvio() {
  subindo = Math.max(0, subindo - 1);
  if (subindo === 0 && typeof window !== "undefined") window.removeEventListener("beforeunload", segurar);
}

export async function guardar(arquivo: Blob, prefixo = "arq") {
  comecouEnvio();
  try {
    const b = await caber(arquivo);
    const nuvem = await enviar(b, prefixo);
    if (nuvem) return nuvem;
    const k = `${prefixo}_${novoId()}`;
    await set(k, b, loja());
    return k;
  } finally {
    terminouEnvio();
  }
}
export async function pegar(k: string): Promise<Blob | undefined> {
  if (!k.startsWith(NUVEM)) return get<Blob>(k, loja());
  const r = await fetch(`/api/arquivos?k=${encodeURIComponent(k)}`, { cache: "no-store" });
  return r.ok ? r.blob() : undefined;
}
export async function apagar(k: string) {
  if (!k.startsWith(NUVEM)) return del(k, loja());
  await fetch(`/api/arquivos?k=${encodeURIComponent(k)}`, { method: "DELETE" });
}
/** Apagar é apagar: os anexos saem junto com o cadastro */
export function apagarAnexos(...listas: (Anexos | undefined)[]) {
  for (const l of listas) for (const a of Object.values(l ?? {})) for (const x of arquivosDe(a)) void apagar(x.chave).catch(() => undefined);
}

/**
 * Na primeira vez que este navegador encontra o banco: sobe os arquivos que só existem aqui e
 * devolve a troca de chave (antiga para nova), para os cadastros apontarem para o banco.
 */
export async function subirArquivosLocais(): Promise<Map<string, string>> {
  const troca = new Map<string, string>();
  for (const k of (await keys(loja())) as string[]) {
    const prefixo = k.split("_")[0];
    const b = PASTAS.includes(prefixo) ? await get<Blob>(k, loja()) : undefined;
    if (!b) continue;
    try {
      const nova = await enviar(b, prefixo);
      if (!nova) return troca;
      troca.set(k, nova);
      await del(k, loja());
    } catch {
      // acima do limite ou fora do tipo: continua só neste navegador
    }
  }
  return troca;
}

/** Recusa o que não é do tipo esperado pelo conteúdo: devolve o motivo ou null */
export async function conferir(b: Blob, aceitos: Tipo[]) {
  return recusa(await cabeca(b), b.size, aceitos);
}

/**
 * O endereço para ver o arquivo dentro do painel. Só PDF e imagem que o navegador desenha, com o tipo
 * tirado do conteúdo: nada que veio de fora vira página. Quem usa solta o endereço ao terminar.
 */
export async function paraVer(b: Blob): Promise<{ url: string; tipo: "pdf" | "imagem" } | null> {
  const t = tipoReal(await cabeca(b));
  if (t !== "pdf" && t !== "jpeg" && t !== "png" && t !== "webp") return null;
  return { url: URL.createObjectURL(new Blob([b], { type: MIME[t] })), tipo: t === "pdf" ? "pdf" : "imagem" };
}

/** Abre PDF e imagem numa aba com o tipo certo; o resto só baixa, nunca vira página */
export async function abrirBlob(b: Blob, nome = "arquivo") {
  const t = tipoReal(await cabeca(b));
  const seguro = new Blob([b], { type: t ? MIME[t] : "application/octet-stream" });
  const u = URL.createObjectURL(seguro);
  if (t && t !== "docx") window.open(u, "_blank", "noopener");
  else {
    const a = document.createElement("a");
    a.href = u;
    a.download = nome;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

/** O mesmo, para o arquivo guardado; false quando ele não está ao alcance de quem pede */
export async function abrir(k: string, nome = "arquivo") {
  const b = await pegar(k);
  if (!b) return false;
  await abrirBlob(b, nome);
  return true;
}

/** Reduz a foto antes de guardar: o navegador não é lugar para arquivo original. */
export async function reduzirFoto(f: Blob, lado = 1600) {
  const img = await createImageBitmap(f);
  const e = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * e);
  c.height = Math.round(img.height * e);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("foto inválida"))), "image/jpeg", 0.82));
}

/** Texto do PDF, no próprio navegador: nada é enviado para fora. */
export async function textoDoPdf(b: Blob) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdf.getDocument({ data: await b.arrayBuffer() }).promise;
  const partes: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 6); i++) {
    const t = await (await doc.getPage(i)).getTextContent();
    partes.push(t.items.map((x) => ("str" in x ? x.str : "")).join(" "));
  }
  return partes.join("\n");
}
