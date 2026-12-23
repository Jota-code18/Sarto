import { createHmac, timingSafeEqual } from "node:crypto";
import { emailEvento, gravar, inserirNovos } from "./banco";
import { agora } from "./datas";
import type { Mensagem } from "./emails";
import type { EmailEnviado } from "./tipos";

/** Envio de e-mail pelo Resend. Só servidor: a chave e o segredo do aviso ficam nas variáveis da Vercel. */
const base = () => process.env.RESEND_BASE ?? "https://api.resend.com";
export const correioLigado = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_REMETENTE);
/** Sem o segredo do aviso, o painel manda mas não fica sabendo se chegou ou foi lido */
export const avisoDoCorreioLigado = () => !!process.env.RESEND_WEBHOOK_SECRET;

const TOLERANCIA = 5 * 60;
/** Assinatura do aviso (padrão Svix): HMAC do id, da hora e do corpo exato, com 5 minutos de tolerância */
export function assinaturaConfere(segredo: string, h: Headers, corpo: string, agoraSeg = Date.now() / 1000): boolean {
  const id = h.get("svix-id") ?? "";
  const hora = h.get("svix-timestamp") ?? "";
  if (!id || !/^\d+$/.test(hora) || Math.abs(agoraSeg - Number(hora)) > TOLERANCIA) return false;
  const chave = Buffer.from(segredo.replace(/^whsec_/, ""), "base64");
  if (!chave.length) return false;
  const certa = createHmac("sha256", chave).update(`${id}.${hora}.${corpo}`).digest();
  return (h.get("svix-signature") ?? "").split(" ").some((p) => {
    const [versao, valor] = p.split(",");
    const veio = Buffer.from(valor ?? "", "base64");
    return versao === "v1" && veio.length === certa.length && timingSafeEqual(veio, certa);
  });
}

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function postar(id: string, para: string[], m: Mensagem, tentativas = 3): Promise<{ provedorId: string } | { motivo: string }> {
  const r = await fetch(`${base()}/emails`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    // a mesma chave por 24 h devolve o primeiro envio: tentar de novo não manda duas vezes
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": id },
    body: JSON.stringify({
      from: process.env.EMAIL_REMETENTE,
      to: para,
      subject: m.assunto,
      html: m.html,
      text: m.texto,
      ...(process.env.EMAIL_RESPOSTA ? { reply_to: process.env.EMAIL_RESPOSTA } : {}),
      tags: [{ name: "registro", value: id }],
    }),
  });
  // o provedor aceita 2 pedidos por segundo: num envio em lote, espera e tenta de novo
  if (r.status === 429 && tentativas > 1) {
    await pausa(1100);
    return postar(id, para, m, tentativas - 1);
  }
  const j = (await r.json().catch(() => ({}))) as { id?: unknown };
  if (r.ok && typeof j.id === "string") return { provedorId: j.id };
  return {
    motivo:
      r.status === 401 || r.status === 403
        ? "O provedor recusou a chave ou o domínio do remetente"
        : r.status === 429
          ? "Passou do limite de envios do provedor"
          : r.status === 422
            ? "O provedor recusou o endereço ou o texto"
            : `O provedor respondeu ${r.status}`,
  };
}

export type ResultadoEnvio = "enviado" | "ja_mandado" | "falhou";
/**
 * Manda um e-mail uma vez só. O registro entra no banco antes do envio: se outro pedido igual já entrou, este
 * para. O que ficou "na fila" ou "não saiu" pode ser tentado de novo com o mesmo id.
 */
export async function mandar(
  e: Omit<EmailEnviado, "assunto" | "situacao" | "em" | "eventos">,
  m: Mensagem,
  antes?: EmailEnviado,
): Promise<{ r: ResultadoEnvio; email: EmailEnviado }> {
  const email: EmailEnviado = { ...e, assunto: m.assunto, situacao: "na_fila", em: agora(), eventos: antes?.eventos ?? [] };
  if (antes && antes.situacao !== "falhou" && antes.situacao !== "na_fila") return { r: "ja_mandado", email: antes };
  const linha = { colecao: "emails", id: email.id, dados: email as unknown as Record<string, unknown> };
  if (antes) await gravar([{ ...linha, op: "salvar" }], e.por);
  else if (!(await inserirNovos([linha], e.por)).length) return { r: "ja_mandado", email };
  const saiu = await postar(email.id, e.para, m).catch(() => ({ motivo: "O provedor de e-mail não respondeu" }));
  const em = agora();
  if ("motivo" in saiu) {
    await emailEvento(email.id, "falhou", em, null, saiu.motivo);
    return { r: "falhou", email: { ...email, situacao: "falhou", motivo: saiu.motivo } };
  }
  await emailEvento(email.id, "enviado", em, saiu.provedorId, null);
  return { r: "enviado", email: { ...email, situacao: "enviado", provedorId: saiu.provedorId } };
}
