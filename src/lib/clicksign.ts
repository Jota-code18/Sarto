import { createHmac, timingSafeEqual } from "node:crypto";
import { type Assinante, corpoAssinante, corpoAtivar, corpoAutenticacao, corpoAviso, corpoDocumento, corpoEnvelope, corpoQualificacao, statusDoEnvelope } from "./assinaturas";
import { linkSeguro } from "./protecao";
import type { Assinatura } from "./tipos";

/**
 * O ClickSign (API v3), só pelo servidor. A chave fica na Vercel e nunca sai daqui. Aceita o nome
 * certo (CLICKSIGN_ACCESS_TOKEN) e o que foi cadastrado primeiro (CLICKSIGN_ACESS_TOKEN).
 * CLICKSIGN_AMBIENTE=sandbox usa a conta de testes.
 */
const chave = () => process.env.CLICKSIGN_ACCESS_TOKEN || process.env.CLICKSIGN_ACESS_TOKEN || "";
const base = () => (process.env.CLICKSIGN_AMBIENTE === "sandbox" ? "https://sandbox.clicksign.com/api/v3" : "https://app.clicksign.com/api/v3");
export const clicksignLigado = () => chave().length >= 20;

/** Recusa do ClickSign, com a primeira mensagem dele (é sobre o pedido, não sobre o painel) */
export class RecusaClicksign extends Error {
  constructor(
    readonly status: number,
    readonly detalhe: string,
  ) {
    super(`clicksign respondeu ${status}`);
  }
}

async function pedir<T = { data?: { id?: string; attributes?: Record<string, unknown>; links?: Record<string, unknown> } }>(
  caminho: string,
  metodo: "GET" | "POST" | "PATCH",
  corpo?: unknown,
): Promise<T> {
  const r = await fetch(`${base()}${caminho}`, {
    method: metodo,
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
    headers: { Authorization: chave(), Accept: "application/vnd.api+json", ...(corpo ? { "Content-Type": "application/vnd.api+json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { errors?: { detail?: unknown; title?: unknown }[] };
    const e = j.errors?.[0];
    const detalhe = typeof e?.detail === "string" ? e.detail : typeof e?.title === "string" ? e.title : "";
    throw new RecusaClicksign(r.status, detalhe.slice(0, 200));
  }
  return (r.status === 204 ? {} : await r.json()) as T;
}
const idDe = (j: { data?: { id?: string } }) => {
  if (!j.data?.id) throw new RecusaClicksign(502, "resposta sem id");
  return j.data.id;
};

/**
 * Cria o envelope, sobe o documento (PDF ou Word, pelo nome), cadastra quem assina, liga cada um ao documento e ativa. O aviso aos
 * assinantes sai por último; se só ele falhar, o envelope fica ativo e o painel avisa.
 */
export async function enviarParaAssinatura(nome: string, nomeArquivo: string, bytes: Uint8Array, assinantes: Assinante[]) {
  const envelopeId = idDe(await pedir("/envelopes", "POST", corpoEnvelope(nome)));
  const documentoId = idDe(await pedir(`/envelopes/${envelopeId}/documents`, "POST", corpoDocumento(nomeArquivo, Buffer.from(bytes).toString("base64"))));
  for (const a of assinantes) {
    const id = idDe(await pedir(`/envelopes/${envelopeId}/signers`, "POST", corpoAssinante(a)));
    await pedir(`/envelopes/${envelopeId}/requirements`, "POST", corpoQualificacao(documentoId, id, a.papel));
    await pedir(`/envelopes/${envelopeId}/requirements`, "POST", corpoAutenticacao(documentoId, id, a.canal));
  }
  await pedir(`/envelopes/${envelopeId}`, "PATCH", corpoAtivar(envelopeId));
  let semAviso = false;
  try {
    await pedir(`/envelopes/${envelopeId}/notifications`, "POST", corpoAviso());
  } catch {
    semAviso = true;
  }
  return { envelopeId, documentoId, semAviso };
}

/** Como o envelope está no ClickSign agora: a fonte da verdade, nunca o corpo do webhook */
export async function statusNoClicksign(envelopeId: string): Promise<Assinatura["status"] | null> {
  const j = await pedir(`/envelopes/${encodeURIComponent(envelopeId)}`, "GET");
  return statusDoEnvelope(j.data?.attributes?.status);
}

/** O PDF assinado. O link do ClickSign vale poucos minutos e só é seguido se for https. */
export async function baixarAssinado(envelopeId: string, documentoId: string): Promise<Uint8Array> {
  const j = await pedir(`/envelopes/${encodeURIComponent(envelopeId)}/documents/${encodeURIComponent(documentoId)}`, "GET");
  const files = (j.data?.links?.files ?? {}) as { signed?: unknown };
  const url = typeof files.signed === "string" ? linkSeguro(files.signed) : undefined;
  if (!url) throw new RecusaClicksign(502, "sem o PDF assinado");
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new RecusaClicksign(r.status, "não baixou o PDF assinado");
  return new Uint8Array(await r.arrayBuffer());
}

/** O webhook vem assinado: Content-Hmac = sha256=<HMAC-SHA256 do corpo com o segredo do webhook> */
export function hmacConfere(segredo: string, corpo: string, cabecalho: string | null): boolean {
  const dado = (cabecalho ?? "").replace(/^sha256=/, "").trim();
  if (!segredo || !/^[0-9a-f]{64}$/i.test(dado)) return false;
  const certo = createHmac("sha256", segredo).update(corpo, "utf8").digest();
  return timingSafeEqual(certo, Buffer.from(dado, "hex"));
}
