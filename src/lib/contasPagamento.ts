import { cnpjValido, cpfValido, lerTel, mascaraDoc, mascaraTel, soDigitos } from "./formato";
import type { ContaPagamento, TipoChavePix } from "./tipos";

/**
 * Dados para pagamento de quem recebe o repasse: a conta no banco, a chave Pix ou as duas. A primeira
 * conta ativa é a do repasse; as outras ficam guardadas.
 */
export const BANCOS: Record<string, string> = {
  "001": "Banco do Brasil",
  "003": "Banco da Amazônia",
  "004": "Banco do Nordeste",
  "021": "Banestes",
  "033": "Santander",
  "037": "Banpará",
  "041": "Banrisul",
  "047": "Banese",
  "070": "BRB",
  "077": "Inter",
  "084": "Sisprime",
  "085": "Ailos",
  "097": "Credisis",
  "099": "Uniprime",
  "104": "Caixa Econômica Federal",
  "121": "Agibank",
  "133": "Cresol",
  "136": "Unicred",
  "197": "Stone",
  "208": "BTG Pactual",
  "212": "Banco Original",
  "218": "BS2",
  "237": "Bradesco",
  "260": "Nubank",
  "290": "PagBank",
  "318": "BMG",
  "323": "Mercado Pago",
  "336": "C6 Bank",
  "341": "Itaú",
  "348": "Banco XP",
  "364": "Efí",
  "380": "PicPay",
  "389": "Mercantil",
  "403": "Cora",
  "422": "Safra",
  "461": "Asaas",
  "542": "InfinitePay",
  "623": "Banco Pan",
  "633": "Rendimento",
  "637": "Sofisa",
  "655": "BV",
  "707": "Daycoval",
  "745": "Citibank",
  "748": "Sicredi",
  "756": "Sicoob",
};
/** Banco fora da lista: o nome vai em bancoNome */
export const OUTRO_BANCO = "outro";
/** A Caixa é a única que identifica a conta também pela operação */
export const pedeOperacao = (c: Pick<ContaPagamento, "banco">) => c.banco === "104";

export const TIPOS_CONTA: Record<ContaPagamento["tipo"], string> = { corrente: "Conta corrente", poupanca: "Conta poupança", pagamento: "Conta de pagamento" };
export const TIPOS_CHAVE: Record<TipoChavePix, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", aleatoria: "Chave aleatória" };

const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
/** O tipo que a chave parece ter; vazio quando não dá para saber */
export function tipoDaChave(chave: string): TipoChavePix | "" {
  const t = chave.trim();
  if (t.includes("@")) return "email";
  if (UUID.test(t)) return "aleatoria";
  if (cpfValido(t)) return "cpf";
  if (cnpjValido(t)) return "cnpj";
  return /^[+\d\s().-]+$/.test(t) && soDigitos(t).length >= 10 && soDigitos(t).length <= 13 ? "telefone" : "";
}
/** O que a pessoa digitou ou colou: guarda sem máscara e corrige o tipo quando a chave só pode ser de outro */
export function lerChave(tipo: TipoChavePix | "", texto: string): Pick<ContaPagamento, "pix" | "pixTipo"> {
  const t = texto.trim();
  const d = soDigitos(t);
  const pixTipo = t.includes("@") ? "email" : UUID.test(t) ? "aleatoria" : tipo === "cpf" && d.length === 14 ? "cnpj" : tipo;
  if (pixTipo === "cpf") return { pixTipo, pix: d.slice(0, 11) };
  if (pixTipo === "cnpj") return { pixTipo, pix: d.slice(0, 14) };
  if (pixTipo === "telefone") return { pixTipo, pix: lerTel(t) };
  return { pixTipo, pix: t };
}
const CHAVE_VALIDA: Record<TipoChavePix, (t: string) => boolean> = {
  cpf: cpfValido,
  cnpj: cnpjValido,
  email: (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t),
  telefone: (t) => t.startsWith("+") || /^(55)?\d{10,11}$/.test(soDigitos(t)),
  aleatoria: (t) => UUID.test(t),
};
/** A chave está preenchida e não é do tipo escolhido */
export const chaveErrada = (c: Pick<ContaPagamento, "pix" | "pixTipo">) => !!c.pix.trim() && !!c.pixTipo && !CHAVE_VALIDA[c.pixTipo](c.pix.trim());

/** A chave do jeito que o banco lê: o telefone leva o +55, senão 11 dígitos passam por CPF */
export function chavePix(c: Pick<ContaPagamento, "pix" | "pixTipo">): string {
  const t = c.pix.trim();
  if (c.pixTipo === "telefone" && !t.startsWith("+")) return `+55${soDigitos(t).replace(/^55(?=\d{10,11}$)/, "")}`;
  return c.pixTipo === "email" || c.pixTipo === "aleatoria" ? t.toLowerCase() : t;
}
/** A chave com a máscara do tipo, para ler na tela */
export const mostrarChave = (c: Pick<ContaPagamento, "pix" | "pixTipo">) =>
  c.pixTipo === "cpf" || c.pixTipo === "cnpj" ? mascaraDoc(c.pix) : c.pixTipo === "telefone" ? mascaraTel(c.pix) : c.pix.trim();

/** "2981-7" num campo só vira número e dígito */
export function numeroEDigito(numero: string, digito = ""): [string, string] {
  const m = /^(\d+)-([\dx]{1,2})$/i.exec(numero.replace(/[\s.]/g, ""));
  return m ? [m[1], m[2].toUpperCase()] : [soDigitos(numero), digito.trim().toUpperCase()];
}
const comDigito = (numero: string, digito?: string) => {
  const [n, d] = numeroEDigito(numero, digito);
  return n && d ? `${n}-${d}` : n;
};
const nomeDoBanco = (c: Pick<ContaPagamento, "banco" | "bancoNome">) =>
  c.banco === OUTRO_BANCO ? (c.bancoNome ?? "").trim() : BANCOS[c.banco] ? `${c.banco} - ${BANCOS[c.banco]}` : "";
/** A conta no banco por extenso; vazia enquanto faltar o banco, a agência ou o número */
export function textoDaConta(c: ContaPagamento): string {
  const [banco, agencia, conta] = [nomeDoBanco(c), comDigito(c.agencia, c.agenciaDv), comDigito(c.conta, c.contaDv)];
  if (!banco || !agencia || !conta) return "";
  return `${banco}, agência ${agencia}, ${TIPOS_CONTA[c.tipo]?.toLowerCase() ?? "conta"} ${conta}${pedeOperacao(c) && c.operacao?.trim() ? `, operação ${c.operacao.trim()}` : ""}`;
}

type ComContas = { pix?: string; outrosPix?: string[]; contas?: ContaPagamento[] };
export const contaVazia = (id: string): ContaPagamento => ({ id, tipo: "corrente", banco: "", agencia: "", conta: "", pixTipo: "", pix: "" });
/** As contas da pessoa. O cadastro de antes tinha só chaves Pix: cada uma vira uma conta sem banco. */
export function contasDe(p?: ComContas): ContaPagamento[] {
  if (Array.isArray(p?.contas)) return p.contas.map((c) => ({ ...contaVazia(""), ...c }));
  return [p?.pix, ...(p?.outrosPix ?? [])].flatMap((x, i) => (x?.trim() ? [{ ...contaVazia(`pix${i}`), pixTipo: tipoDaChave(x), pix: x.trim() }] : []));
}
/** Grava as contas no lugar das chaves soltas: o destino do repasse sai de um lugar só */
export function comContas<T extends ComContas>(p: T, contas: ContaPagamento[]): T {
  const n: T = { ...p, contas };
  delete n.pix;
  delete n.outrosPix;
  if (!contas.length) delete n.contas;
  return n;
}
const serve = (c: ContaPagamento) => !c.inativa && (!!c.pix.trim() || !!textoDaConta(c));
export const contasAtivas = (p?: ComContas) => contasDe(p).filter(serve);
/** Para onde vai o dinheiro: a chave e a conta da primeira ativa */
export function destinoDe(p?: ComContas): { pix: string; conta?: string } {
  const c = contasAtivas(p)[0];
  const conta = c && textoDaConta(c);
  return { pix: c ? chavePix(c) : "", ...(conta ? { conta } : {}) };
}
/** Uma linha por conta ativa, para o contrato e a ficha do jurídico */
export const textoPagamento = (p?: ComContas) =>
  contasAtivas(p)
    .map((c) => [c.pix.trim() && `Pix ${mostrarChave(c)}`, textoDaConta(c)].filter(Boolean).join(", "))
    .join("; ");

/** O que falta para esta conta servir: a chave Pix, a conta inteira ou as duas */
export function faltaNaConta(c: ContaPagamento): string[] {
  const [agencia, conta] = [numeroEDigito(c.agencia)[0], numeroEDigito(c.conta)[0]];
  const banco = !!(c.banco || agencia || conta);
  const pix = !!(c.pix.trim() || c.pixTipo);
  if (!banco && !pix) return ["a conta ou a chave Pix"];
  return [
    ...(banco && !nomeDoBanco(c) ? ["banco"] : []),
    ...(banco && pedeOperacao(c) && !c.operacao?.trim() ? ["operação"] : []),
    ...(banco && !agencia ? ["agência"] : []),
    ...(banco && !conta ? ["número da conta"] : []),
    ...(pix && !c.pixTipo ? ["tipo da chave Pix"] : []),
    ...(pix && !c.pix.trim() ? ["chave Pix"] : []),
    ...(chaveErrada(c) ? [`${TIPOS_CHAVE[c.pixTipo as TipoChavePix]} válido na chave Pix`] : []),
  ];
}
/** O que impede de salvar o contrato. A chave solta do cadastro antigo não trava. */
export const faltaNasContas = (k: { proprietario: ComContas; coproprietarios?: ComContas[] }) => [
  ...new Set([k.proprietario, ...(k.coproprietarios ?? [])].flatMap((p) => (Array.isArray(p.contas) ? p.contas : []).flatMap(faltaNaConta))),
];
