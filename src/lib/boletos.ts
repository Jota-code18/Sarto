import { emailsDe } from "./contatos";
import { br, brCompLongo, type Dia, hoje, maisDias } from "./datas";
import { arred, docValido, lerValor, soDigitos } from "./formato";
import { acrescimos, intermediacao, semInquilino, situacao, totalCobranca } from "./locacao";
import type { Boleto, Cobranca, Contrato } from "./tipos";

/**
 * Boleto do aluguel no Sicoob, com Pix no mesmo documento. Aqui ficam as regras; quem fala com o banco é
 * src/lib/sicoob.ts, no servidor. Campos e códigos conferidos na documentação da API de Cobrança Bancária V3
 * (developers.sicoob.com.br) em 23/12/2026.
 */
export const SITUACAO_BOLETO: Record<Boleto["situacao"], { nome: string; tom: "ok" | "neutro" | "alerta" | "erro" }> = {
  enviando: { nome: "Sem resposta do banco", tom: "alerta" },
  aberto: { nome: "Em aberto", tom: "neutro" },
  pago: { nome: "Pago", tom: "ok" },
  baixado: { nome: "Baixado", tom: "neutro" },
  recusado: { nome: "Recusado", tom: "erro" },
};

/** Depois do vencimento o banco ainda aceita o mesmo boleto por este tempo, já com multa e juros */
const LIMITE_DIAS = 60;

/** Os boletos da fatura, do mais novo ao mais antigo */
export const boletosDa = (boletos: Boleto[], cobrancaId: string) => boletos.filter((b) => b.cobrancaId === cobrancaId).sort((a, b) => b.em.localeCompare(a.em));
export const boletoAberto = (boletos: Boleto[], cobrancaId: string) => boletosDa(boletos, cobrancaId).find((b) => b.situacao === "aberto");

/** O que falta no cadastro para o banco aceitar: o pagador precisa de documento e endereço completos */
export function faltaParaBoleto(k: Contrato): string[] {
  const f: string[] = [];
  if (!k.inquilino.nome.trim()) f.push("nome do inquilino");
  if (!docValido(k.inquilino.doc)) f.push("CPF ou CNPJ do inquilino");
  if (!k.endereco.trim()) f.push("endereço do imóvel");
  if (!k.bairro.trim()) f.push("bairro");
  if (soDigitos(k.cep ?? "").length !== 8) f.push("CEP");
  if (!k.cidade?.trim()) f.push("cidade");
  if (!/^[A-Za-z]{2}$/.test(k.uf?.trim() ?? "")) f.push("UF");
  return f;
}

/** Fatura que pode ganhar boleto: em aberto, com valor e de contrato que a Sarto administra */
export function recusaDoBoleto(c: Cobranca, k: Contrato): string | null {
  if (intermediacao(k)) return "Contrato só de intermediação não tem cobrança";
  if (semInquilino(k)) return "Imóvel ainda sem inquilino não tem cobrança";
  if (c.pagoEm) return "Esta fatura já está paga";
  if (c.cancelada) return "Esta fatura está cancelada";
  if (totalCobranca(c) <= 0) return "Esta fatura não tem valor a cobrar";
  const f = faltaParaBoleto(k);
  return f.length ? `Falta no contrato: ${f.join(", ")}` : null;
}

export interface ValoresBoleto {
  valor: number;
  vencimento: Dia;
  /** o banco soma sozinho depois do vencimento, então o mesmo boleto vale atualizado */
  multaPct: number;
  jurosMes: number;
}
/** Em dia: o valor da fatura. Em atraso: o total de hoje, que já tem a multa, com vencimento hoje e só juros dali em diante. */
export function valoresDoBoleto(c: Cobranca, k: Contrato, ref: Dia = hoje()): ValoresBoleto {
  if (situacao(c, ref) === "atrasada") return { valor: acrescimos(c, k, ref).total, vencimento: ref, multaPct: 0, jurosMes: k.jurosMes || 0 };
  return { valor: totalCobranca(c), vencimento: c.vencimento, multaPct: k.multaPct || 0, jurosMes: k.jurosMes || 0 };
}

const corta = (t: string, n: number) => t.trim().replace(/\s+/g, " ").slice(0, n).trim();

export interface ContaSicoob {
  numeroCliente: number;
  conta: number;
}
/** O pedido de inclusão. Opcional vazio não vai: a API recusa campo opcional sem valor. */
export function corpoDoBoleto(c: Cobranca, k: Contrato, v: ValoresBoleto, seuNumero: string, conta: ContaSicoob, ref: Dia = hoje()) {
  const depois = maisDias(v.vencimento, 1);
  const email = emailsDe(k.inquilino)[0];
  return {
    numeroCliente: conta.numeroCliente,
    codigoModalidade: 1,
    numeroContaCorrente: conta.conta,
    // RC: recibo, a espécie que cabe em aluguel
    codigoEspecieDocumento: "RC",
    dataEmissao: ref,
    seuNumero,
    // quem emite e entrega é a Sarto
    identificacaoEmissaoBoleto: 2,
    identificacaoDistribuicaoBoleto: 2,
    valor: arred(v.valor),
    dataVencimento: v.vencimento,
    dataLimitePagamento: maisDias(v.vencimento, LIMITE_DIAS),
    tipoDesconto: 0,
    // 2: percentual
    ...(v.multaPct > 0 ? { tipoMulta: 2, dataMulta: depois, valorMulta: v.multaPct } : { tipoMulta: 0 }),
    // 2: taxa mensal; 3: isento
    ...(v.jurosMes > 0 ? { tipoJurosMora: 2, dataJurosMora: depois, valorJurosMora: v.jurosMes } : { tipoJurosMora: 3 }),
    numeroParcela: 1,
    // 3: não negativar e não protestar; isso é decisão de gente
    codigoNegativacao: 3,
    codigoProtesto: 3,
    pagador: {
      numeroCpfCnpj: soDigitos(k.inquilino.doc),
      nome: corta(k.inquilino.nome, 50),
      endereco: corta(k.endereco, 40),
      bairro: corta(k.bairro, 30),
      cidade: corta(k.cidade ?? "", 40),
      cep: soDigitos(k.cep ?? ""),
      uf: (k.uf ?? "").trim().toUpperCase(),
      ...(email ? { email } : {}),
    },
    mensagensInstrucao: [corta(`Aluguel de ${brCompLongo(c.comp)}`, 40), corta(k.imovel, 40)].filter(Boolean),
    gerarPdf: false,
    // 1: com Pix
    codigoCadastrarPIX: 1,
  };
}

/** A fatura mudou de valor ou de vencimento depois do boleto: ele cobra o número antigo */
export const boletoDesatualizado = (b: Pick<Boleto, "valorFatura" | "vencimento" | "situacao">, c: Cobranca) =>
  b.situacao === "aberto" && !c.pagoEm && (arred(b.valorFatura) !== arred(totalCobranca(c)) || b.vencimento < c.vencimento);

export interface ConsultaSicoob {
  situacaoBoleto?: string;
  listaHistorico?: { dataHistorico?: string; descricaoHistorico?: string }[];
}
export interface Liquidacao {
  pagoEm: Dia;
  valorPago: number;
  /** o histórico do banco não trouxe o valor: saiu do valor do boleto com multa e juros até o dia */
  calculado: boolean;
}
/**
 * O boleto foi pago? Só "Liquidado" conta. A data e o valor vêm do histórico do banco; quando ele não traz o
 * valor, vale a conta do próprio boleto, e a tela avisa para conferir no extrato.
 */
export function lerLiquidacao(r: ConsultaSicoob, b: Pick<Boleto, "valor" | "vencimento" | "multaPct" | "jurosMes">, ref: Dia = hoje()): Liquidacao | null {
  if (!/^liquidado$/i.test(r.situacaoBoleto?.trim() ?? "")) return null;
  const h = (r.listaHistorico ?? []).filter((x) => /liquida/i.test(x.descricaoHistorico ?? "")).at(-1);
  const data = h?.dataHistorico?.slice(0, 10) ?? "";
  const pagoEm = /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : ref;
  const lido = lerValor(/R\$\s*([\d.,]+)/.exec(h?.descricaoHistorico ?? "")?.[1] ?? "");
  if (lido > 0) return { pagoEm, valorPago: arred(lido), calculado: false };
  const conta = { aluguel: b.valor, vencimento: b.vencimento, encargos: 0, extra: 0, pagoEm } as Cobranca;
  return { pagoEm, valorPago: acrescimos(conta, b, pagoEm).total, calculado: true };
}

export const textoDoBoleto = (b: Boleto) => (b.situacao === "pago" && b.pagoEm ? `Pago em ${br(b.pagoEm)}` : SITUACAO_BOLETO[b.situacao].nome);
