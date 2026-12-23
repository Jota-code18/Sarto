import { lerColecao, lerUm } from "@/lib/banco";
import { boletoAberto, boletoDesatualizado } from "@/lib/boletos";
import { emailsDe } from "@/lib/contatos";
import { mandar } from "@/lib/correio";
import { type Dia, hojeNoBrasil } from "@/lib/datas";
import { emailCobranca, emailsDoRepasse, idDoAviso, idDoEnvio } from "@/lib/emails";
import { totalCobranca } from "@/lib/locacao";
import type { Boleto, Cobranca, Contrato, EmailEnviado, Repasse } from "@/lib/tipos";

export type Resultado = { id: string; r: "enviado" | "ja_mandado" | "falhou" | "recusado"; motivo?: string };

/** O aviso da fatura leva o Pix e a linha do boleto em aberto, se ele ainda cobra o valor certo */
export async function mandarAviso(c: Cobranca, k: Contrato, por: string, passo?: number, ref: Dia = hojeNoBrasil()): Promise<Resultado> {
  if (c.pagoEm || c.cancelada || totalCobranca(c) <= 0) return { id: c.id, r: "recusado", motivo: "A fatura não está em aberto" };
  const para = emailsDe(k.inquilino);
  if (!para.length) return { id: c.id, r: "recusado", motivo: `${k.inquilino.nome} não tem e-mail no contrato` };
  const id = passo === undefined ? idDoEnvio(c.id, ref) : idDoAviso(c.id, passo);
  const [antes, boletos] = await Promise.all([lerUm<EmailEnviado>("emails", id), lerColecao<Boleto>("boletos", "cobrancaId", c.id)]);
  const b = boletoAberto(boletos, c.id);
  const boleto = b && b.ambiente === "producao" && !boletoDesatualizado(b, c) ? b : undefined;
  const { r, email } = await mandar(
    { id, tipo: "aviso", ...(passo === undefined ? {} : { passo }), contratoId: k.id, cobrancaId: c.id, para: para.slice(0, 5), por },
    emailCobranca(c, k, boleto, ref),
    antes ?? undefined,
  );
  return { id: c.id, r, ...(r === "falhou" && email.motivo ? { motivo: email.motivo } : {}) };
}

/** O extrato vai para cada pessoa que recebe, com a parte dela */
export async function mandarExtrato(rep: Repasse, k: Contrato, por: string, ref: Dia = hojeNoBrasil()): Promise<Resultado> {
  const c = (await lerColecao<Cobranca>("cobrancas", "contratoId", k.id)).find((x) => x.comp === rep.comp);
  const cartas = emailsDoRepasse(rep, k, c);
  if (!cartas.length) return { id: rep.id, r: "recusado", motivo: `${k.proprietario.nome} não tem e-mail no contrato` };
  const saiu: Resultado[] = [];
  for (const x of cartas) {
    const id = idDoEnvio(rep.id, ref, x.donoId);
    const antes = await lerUm<EmailEnviado>("emails", id);
    const { r, email } = await mandar({ id, tipo: "repasse", contratoId: k.id, repasseId: rep.id, para: x.para.slice(0, 5), por }, x.mensagem, antes ?? undefined);
    saiu.push({ id: rep.id, r, ...(r === "falhou" && email.motivo ? { motivo: email.motivo } : {}) });
  }
  return saiu.find((s) => s.r === "falhou") ?? saiu.find((s) => s.r === "enviado") ?? saiu[0];
}
