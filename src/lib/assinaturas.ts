import { emailsDe, procuradorDe, telsDe } from "./contatos";
import { ITENS_VISTORIA_ASSINADA } from "./contratacao";
import { coproprietariosDe } from "./donos";
import { cpfValido, mascaraDoc, soDigitos, telDeFora } from "./formato";
import { type ComFiadores, fiadoresDe, outrosInquilinosDe } from "./partes";
import { MIME } from "./tipoArquivo";
import type { Assinatura, CanalAssinatura, Checklist, ContratacaoLocacao, Feito, PapelAssinante, Pessoa } from "./tipos";

/**
 * Assinatura eletrônica pelo ClickSign (issue #81), sem segredo: o que a tela mostra, o que a rota
 * aceita e o corpo de cada pedido à API v3. Quem fala com o ClickSign é src/lib/clicksign.ts.
 */
export const NOMES_PAPEL: Record<PapelAssinante, string> = {
  proprietario: "Proprietário",
  coproprietario: "Coproprietário",
  procurador: "Procurador do proprietário",
  inquilino: "Inquilino",
  fiador: "Fiador",
  proponente: "Proponente",
  incorporadora: "Incorporadora",
  testemunha: "Testemunha",
  sarto: "Sarto",
  vistoriador: "Vistoriador",
  outro: "Outro",
};
/** O papel de cada um no documento, como o ClickSign escreve no PDF assinado */
const ROLE: Record<PapelAssinante, string> = {
  proprietario: "lessor",
  coproprietario: "lessor",
  // assina pelo proprietário; o contrato diz que ele o representa
  procurador: "sign",
  inquilino: "lessee",
  fiador: "guarantor",
  // reserva de preferência não é compra e venda: assinam como partes, sem o papel de comprador ou vendedor
  proponente: "sign",
  incorporadora: "sign",
  testemunha: "witness",
  sarto: "sign",
  vistoriador: "sign",
  outro: "sign",
};
export const NOMES_DOC: Record<Assinatura["doc"], string> = {
  contrato: "Contrato de locação",
  vistoria: "Laudo de vistoria de entrada",
  reserva: "Contrato de reserva",
  acordo: "Acordo de pagamento",
};
/** Os documentos do card da locação; o contrato de reserva e o acordo têm envio próprio */
export type DocDoCard = Exclude<Assinatura["doc"], "reserva" | "acordo">;
/** O tipo do PDF assinado no catálogo de documentos */
export const TIPO_ASSINADO: Record<DocDoCard, string> = { contrato: "contrato_locacao", vistoria: "vistoria_entrada" };

export interface Assinante {
  nome: string;
  email: string;
  tel: string;
  cpf: string;
  papel: PapelAssinante;
  canal: CanalAssinatura;
}
export interface PedidoEnvio {
  contratacaoId: string;
  doc: DocDoCard;
  /** chave do PDF no bucket do painel */
  arquivo: string;
  nomeArquivo: string;
  assinantes: Assinante[];
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const PDF = /^nuvem:documentos\/[a-z0-9]{6,14}\.pdf$/;
const PAPEIS = Object.keys(NOMES_PAPEL) as PapelAssinante[];
const MAX_ASSINANTES = 12;
const texto = (x: unknown, max: number) => (typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Celular com DDD, sem o 55: o ClickSign pede 10 ou 11 dígitos. Número de fora do Brasil não serve: vai por e-mail */
const telAssinante = (t: string) => (telDeFora(t) ? "" : soDigitos(t).replace(/^55(?=\d{10,11}$)/, ""));

/** O que falta para este assinante receber o pedido; vazio quando está pronto */
export function faltaNoAssinante(a: Assinante): string | null {
  if (a.nome.split(" ").filter((p) => p.length > 1).length < 2) return "nome e sobrenome";
  if (a.canal === "email" && !EMAIL.test(a.email)) return "e-mail válido";
  if (a.canal === "whatsapp" && !/^\d{10,11}$/.test(telAssinante(a.tel))) return "celular com DDD";
  if (a.email && !EMAIL.test(a.email)) return "e-mail válido";
  if (a.cpf && !cpfValido(a.cpf)) return "CPF válido (ou deixe em branco)";
  return null;
}
/** O mesmo para a lista toda, dizendo de quem é cada falta */
export const faltaNosAssinantes = (lista: Assinante[]): string[] =>
  lista.length
    ? lista.flatMap((a) => {
        const f = faltaNoAssinante(a);
        return f ? [a.nome.trim() ? `${a.nome.trim()} (${f})` : f] : [];
      })
    : ["quem assina"];

/** Confere o pedido que a tela mandou: só os campos esperados, com teto de tamanho */
export function validarEnvio(x: unknown): { pedido: PedidoEnvio } | { erro: string } {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const contratacaoId = texto(o.contratacaoId, 60);
  const doc = o.doc === "vistoria" ? "vistoria" : o.doc === "contrato" ? "contrato" : null;
  const arquivo = texto(o.arquivo, 80);
  if (!ID.test(contratacaoId) || !doc || !PDF.test(arquivo)) return { erro: "Pedido inválido" };
  const quem = lerAssinantes(o.assinantes);
  if ("erro" in quem) return quem;
  const nomeArquivo = `${
    texto(o.nomeArquivo, 90)
      .replace(/\.pdf$/i, "")
      .replace(/[^\p{L}\p{N} ._-]/gu, "") || NOMES_DOC[doc]
  }.pdf`;
  return { pedido: { contratacaoId, doc, arquivo, nomeArquivo, assinantes: quem.assinantes } };
}

/** O pedido do contrato de reserva: o documento sai da minuta liberada, então a tela só diz de quem é e quem assina */
export function validarEnvioReserva(x: unknown): { reservaId: string; assinantes: Assinante[] } | { erro: string } {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const reservaId = texto(o.reservaId, 60);
  if (!ID.test(reservaId)) return { erro: "Pedido inválido" };
  const quem = lerAssinantes(o.assinantes);
  if ("erro" in quem) return quem;
  for (const papel of ["proponente", "incorporadora"] as const)
    if (!quem.assinantes.some((a) => a.papel === papel)) return { erro: `Falta quem assina como ${NOMES_PAPEL[papel].toLowerCase()}` };
  return { reservaId, assinantes: quem.assinantes };
}

/** O pedido do acordo de um caso de despejo: como na reserva, o documento sai do texto liberado */
export function validarEnvioAcordo(x: unknown): { despejoId: string; assinantes: Assinante[] } | { erro: string } {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const despejoId = texto(o.despejoId, 60);
  if (!ID.test(despejoId)) return { erro: "Pedido inválido" };
  const quem = lerAssinantes(o.assinantes);
  return "erro" in quem ? quem : { despejoId, assinantes: quem.assinantes };
}

function lerAssinantes(x: unknown): { assinantes: Assinante[] } | { erro: string } {
  const lista = Array.isArray(x) ? x : [];
  if (!lista.length) return { erro: "Escolha pelo menos um assinante" };
  if (lista.length > MAX_ASSINANTES) return { erro: `No máximo ${MAX_ASSINANTES} assinantes` };
  const assinantes: Assinante[] = [];
  for (const b of lista) {
    const a = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    const papel = PAPEIS.includes(a.papel as PapelAssinante) ? (a.papel as PapelAssinante) : null;
    const canal = a.canal === "whatsapp" ? "whatsapp" : a.canal === "email" ? "email" : null;
    if (!papel || !canal) return { erro: "Pedido inválido" };
    const s: Assinante = { nome: texto(a.nome, 120), email: texto(a.email, 254).toLowerCase(), tel: texto(a.tel, 30), cpf: texto(a.cpf, 20), papel, canal };
    const falta = faltaNoAssinante(s);
    if (falta) return { erro: `${s.nome || NOMES_PAPEL[papel]}: falta ${falta}` };
    assinantes.push(s);
  }
  const emails = assinantes.flatMap((a) => (a.email ? [a.email] : []));
  if (new Set(emails).size !== emails.length) return { erro: "Dois assinantes com o mesmo e-mail" };
  return { assinantes };
}

/** Proprietário (ou o procurador dele), coproprietários, inquilinos e fiadores do card, prontos para conferir e completar na tela */
export function assinantesDoCard(c: Pick<ContratacaoLocacao, "proprietario" | "coproprietarios" | "inquilino" | "outrosInquilinos"> & { ficha?: ComFiadores }): Assinante[] {
  const de = (p: Pessoa | undefined, papel: PapelAssinante): Assinante[] =>
    p?.nome?.trim()
      ? [
          {
            nome: p.nome.trim(),
            email: emailsDe(p)[0] ?? "",
            tel: telsDe(p)[0] ?? "",
            cpf: soDigitos(p.doc ?? "").length === 11 ? p.doc : "",
            papel,
            canal: emailsDe(p).length ? "email" : "whatsapp",
          },
        ]
      : [];
  const procurador = procuradorDe(c.proprietario);
  return [
    ...(procurador ? de(procurador, "procurador") : de(c.proprietario, "proprietario")),
    ...coproprietariosDe(c).flatMap((x) => de(x, "coproprietario")),
    ...[c.inquilino, ...outrosInquilinosDe(c)].flatMap((x) => de(x, "inquilino")),
    ...fiadoresDe(c.ficha ?? {}).flatMap((x) => de(x, "fiador")),
  ];
}

/* Corpos da API v3 (JSON:API). Ver https://developers.clicksign.com */
export const corpoEnvelope = (nome: string) => ({
  data: { type: "envelopes", attributes: { name: nome.slice(0, 200), locale: "pt-BR", auto_close: true, remind_interval: 3, block_after_refusal: true } },
});
/** O ClickSign recebe PDF e Word; o tipo segue a extensão do nome */
export const corpoDocumento = (nomeArquivo: string, base64: string) => ({
  data: { type: "documents", attributes: { filename: nomeArquivo, content_base64: `data:${/\.docx$/i.test(nomeArquivo) ? MIME.docx : MIME.pdf};base64,${base64}` } },
});
export function corpoAssinante(a: Assinante) {
  const cpf = a.cpf && cpfValido(a.cpf) ? mascaraDoc(a.cpf) : "";
  const tel = telAssinante(a.tel);
  return {
    data: {
      type: "signers",
      attributes: {
        name: a.nome,
        ...(a.email ? { email: a.email } : {}),
        ...(tel.length >= 10 ? { phone_number: tel } : {}),
        has_documentation: !!cpf,
        ...(cpf ? { documentation: cpf } : {}),
        communicate_events:
          a.canal === "whatsapp"
            ? { signature_request: "whatsapp", signature_reminder: "none", document_signed: "whatsapp" }
            : { signature_request: "email", signature_reminder: "email", document_signed: "email" },
      },
    },
  };
}
const ligar = (documentoId: string, assinanteId: string) => ({
  document: { data: { type: "documents", id: documentoId } },
  signer: { data: { type: "signers", id: assinanteId } },
});
/** O que a pessoa faz no documento (concordar, no papel dela) */
export const corpoQualificacao = (documentoId: string, assinanteId: string, papel: PapelAssinante) => ({
  data: { type: "requirements", attributes: { action: "agree", role: ROLE[papel] }, relationships: ligar(documentoId, assinanteId) },
});
/** Como ela prova quem é: o código chega pelo mesmo canal do pedido */
export const corpoAutenticacao = (documentoId: string, assinanteId: string, canal: CanalAssinatura) => ({
  data: { type: "requirements", attributes: { action: "provide_evidence", auth: canal }, relationships: ligar(documentoId, assinanteId) },
});
export const corpoAtivar = (envelopeId: string) => ({ data: { id: envelopeId, type: "envelopes", attributes: { status: "running" } } });
export const corpoAviso = () => ({ data: { type: "notifications", attributes: {} } });

/** O estado do envelope no ClickSign, no que o painel guarda */
export function statusDoEnvelope(s: unknown): Assinatura["status"] | null {
  if (s === "closed") return "assinado";
  if (s === "canceled" || s === "cancelled" || s === "refused") return "cancelado";
  return null;
}

/** Eventos do webhook que podem fechar ou cancelar um envelope: o painel reconsulta o ClickSign */
const EVENTOS_DE_FIM = new Set(["auto_close", "close", "document_closed", "cancel", "deadline", "refusal"]);
export function eventoDoWebhook(x: unknown): { nome: string; chaves: string[]; fim: boolean } | null {
  const o = (x && typeof x === "object" ? x : {}) as { event?: { name?: unknown }; document?: { key?: unknown }; envelope?: { key?: unknown; id?: unknown } };
  const nome = typeof o.event?.name === "string" ? o.event.name.slice(0, 40) : "";
  if (!nome) return null;
  const chaves = [o.document?.key, o.envelope?.key, o.envelope?.id].filter((k): k is string => typeof k === "string" && ID.test(k));
  return { nome, chaves, fim: EVENTOS_DE_FIM.has(nome) };
}

/**
 * O checklist do card com o que o ClickSign já fez: envio marca "enviado"; envelope fechado marca
 * "assinado" (contrato) ou todas as assinaturas da vistoria. O que alguém marcou à mão vale primeiro.
 */
export function comAssinaturas(check: Checklist, envios: Assinatura[]): { check: Checklist; doClicksign: string[] } {
  const n: Checklist = { ...check };
  const doClicksign: string[] = [];
  const marca = (id: string, f: Feito | undefined) => {
    if (!f || n[id]) return;
    n[id] = f;
    doClicksign.push(id);
  };
  for (const a of [...envios].sort((x, y) => x.enviado.em.localeCompare(y.enviado.em))) {
    if (a.doc === "contrato") {
      if (a.status !== "cancelado") marca("enviado", a.enviado);
      if (a.status === "assinado") marca("assinado", a.concluido);
    } else if (a.doc === "vistoria" && a.status === "assinado") for (const i of ITENS_VISTORIA_ASSINADA) marca(i, a.concluido);
  }
  return { check: n, doClicksign };
}
