import type { Pessoa, Proprietario } from "./tipos";

/**
 * Contatos das partes do contrato: o principal (que recebe avisos e o pedido de assinatura) e os
 * outros que a pessoa quiser deixar, como um segundo e-mail ou outra chave Pix.
 */
const juntar = (principal: string | undefined, outros: string[] | undefined) => {
  const vistos = new Set<string>();
  return [principal, ...(outros ?? [])].flatMap((x) => {
    const t = x?.trim() ?? "";
    const k = t.toLowerCase();
    if (!t || vistos.has(k)) return [];
    vistos.add(k);
    return [t];
  });
};

/** E-mails da pessoa, o principal primeiro, sem vazio nem repetido */
export const emailsDe = (p?: Pessoa) => juntar(p?.email, p?.outrosEmails);
/** Telefones da pessoa, o principal primeiro */
export const telsDe = (p?: Pessoa) => juntar(p?.tel, p?.outrosTels);
/** Chaves Pix do proprietário, a do repasse primeiro */
export const pixDe = (p?: Proprietario) => juntar(p?.pix, p?.outrosPix);

/** O procurador que assina pelo proprietário: só quando marcado e com nome */
export const procuradorDe = (p?: Proprietario): Pessoa | undefined => (p?.temProcurador && p.procurador?.nome?.trim() ? p.procurador : undefined);
