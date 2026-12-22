"use client";
import { createStore, del, get, keys, set } from "idb-keyval";
import { arquivosDe } from "./anexos";
import { novoId } from "./formato";
import { MIME, recusa, type Tipo, tipoReal } from "./tipoArquivo";
import type { Anexos } from "./tipos";

/**
 * Arquivos (PDF, fotos, .docx). Com o banco da Sarto ligado, vão para o bucket privado e a chave
 * começa com "nuvem:". Sem o banco, ficam no IndexedDB deste navegador, como antes.
 */
const loja = () => createStore("sarto-arquivos", "arquivos");
const NUVEM = "nuvem:";
const PASTAS = ["cert", "foto", "modelo", "doc", "contrato", "venda", "captdoc", "conta", "documento", "reserva"];

/** O que a Vercel aceita por pedido, com folga para o resto do formulário */
const LIMITE_NUVEM = 4 * 1024 * 1024;

/** Sobe para o banco. Devolve null quando o banco está desligado; erro de verdade vira exceção. */
async function enviar(b: Blob, prefixo: string) {
  if (!PASTAS.includes(prefixo)) return null;
  if (b.size > LIMITE_NUVEM) throw new Error("Arquivo acima de 4 MB. Reduza o PDF ou mande uma foto menor e tente de novo.");
  const form = new FormData();
  form.set("arquivo", b);
  form.set("pasta", prefixo);
  const r = await fetch("/api/arquivos", { method: "POST", body: form });
  if (r.status === 503 || r.status === 404) return null;
  const j = (await r.json().catch(() => ({}))) as { chave?: string; erro?: string };
  if (r.status === 413) throw new Error("Arquivo acima de 4 MB. Reduza o PDF ou mande uma foto menor e tente de novo.");
  if (!r.ok || !j.chave) throw new Error(j.erro ?? "Não consegui guardar o arquivo. Tente de novo.");
  return j.chave;
}

/** Foto do celular passa de 4 MB fácil: chega reduzida. PDF e .docx vão como estão. */
async function caber(b: Blob): Promise<Blob> {
  if (b.size <= LIMITE_NUVEM || !/^image\/(jpeg|png|webp)$/.test(b.type)) return b;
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
      // acima de 4 MB ou fora do tipo: continua só neste navegador
    }
  }
  return troca;
}

const cabeca = async (b: Blob) => new Uint8Array(await b.slice(0, 4096).arrayBuffer());

/** Recusa o que não é do tipo esperado pelo conteúdo: devolve o motivo ou null */
export async function conferir(b: Blob, aceitos: Tipo[]) {
  return recusa(await cabeca(b), b.size, aceitos);
}

/** Abre PDF e imagem numa aba com o tipo certo; o resto só baixa, nunca vira página */
export async function abrir(k: string, nome = "arquivo") {
  const b = await pegar(k);
  if (!b) return false;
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

/** Preenche um .docx da Gabi com {{campos}}, preservando a formatação dela. */
export async function preencherDocx(b: Blob, campos: Record<string, string>, aviso?: string) {
  const [{ default: PizZip }, { default: Docx }] = await Promise.all([import("pizzip"), import("docxtemplater")]);
  const doc = new Docx(new PizZip(await b.arrayBuffer()), {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{{", end: "}}" },
    nullGetter: (p: { value?: string }) => `{{${p.value ?? ""}}}`,
  });
  doc.render(campos);
  const z = doc.getZip();
  if (aviso) {
    const xml = z.file("word/document.xml")?.asText() ?? "";
    const par = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="A5332B"/><w:sz w:val="24"/></w:rPr><w:t>${aviso}</w:t></w:r></w:p>`;
    z.file("word/document.xml", xml.replace(/<w:body>/, `<w:body>${par}`));
  }
  return z.generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }) as Blob;
}

export async function textoDoDocx(b: Blob) {
  const [{ default: PizZip }, { default: Docx }] = await Promise.all([import("pizzip"), import("docxtemplater")]);
  return new Docx(new PizZip(await b.arrayBuffer()), { delimiters: { start: "{{", end: "}}" } }).getFullText() as string;
}

/** Texto simples em .docx, sem biblioteca extra: o mínimo que o Word abre. */
export async function docxDeTexto(texto: string, aviso?: string) {
  const { default: PizZip } = await import("pizzip");
  const z = new PizZip();
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const par = (o: string) => `<w:p><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/>${o}</w:pPr>`;
  const corpo = texto
    .split("\n")
    .map((l, i) => {
      const titulo = i === 0 || /^(CLÁUSULA|PARTES|CONDIÇÕES|LOCADOR|LOCATÁRIO|PROMITENTE|INTERMEDIADORA|PROPRIETÁRIO|ADMINISTRADORA|CONTRATANTE|CORRETOR)/.test(l);
      return `${par(i === 0 ? '<w:jc w:val="center"/>' : '<w:jc w:val="both"/>')}<w:r><w:rPr>${titulo ? "<w:b/>" : ""}<w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`;
    })
    .join("");
  const topo = aviso ? `${par('<w:jc w:val="center"/>')}<w:r><w:rPr><w:b/><w:color w:val="A5332B"/><w:sz w:val="24"/></w:rPr><w:t>${esc(aviso)}</w:t></w:r></w:p>` : "";
  z.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  z.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  z.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${topo}${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return z.generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }) as Blob;
}
