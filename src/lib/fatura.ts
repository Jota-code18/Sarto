import { br, brComp, competencia, type Dia, hoje, maisComp, maisDias } from "./datas";
import { arred } from "./formato";
import type { Cobranca, Contrato, LadoFatura, LancamentoContrato, LancamentoFatura, Regras, Repasse } from "./tipos";

/**
 * A fatura do aluguel, no modelo do JetImob: cada lançamento tem De (débito) e Para (crédito) entre o
 * locatário, o locador e o intermediador (a Sarto). O que o locatário paga é a soma dos débitos menos os
 * créditos dele; o que o locador recebe é a soma dos créditos menos os débitos; o que sobra fica com a
 * Sarto. Todo lançamento sai de um lado e entra em outro, então as três partes sempre fecham.
 */
export const LADOS: { id: LadoFatura; nome: string }[] = [
  { id: "locatario", nome: "Locatário" },
  { id: "locador", nome: "Locador" },
  { id: "intermediador", nome: "Sarto" },
];
export const nomeLado = (l: LadoFatura) => LADOS.find((x) => x.id === l)?.nome ?? l;

/** Categorias do JetImob, para a mesma palavra valer nos dois sistemas */
export const CATEGORIAS_FATURA = [
  "Acordo",
  "Água",
  "Aluguel",
  "Análise de crédito",
  "Assinatura digital",
  "Caução",
  "Chamada extra",
  "Condomínio",
  "Desconto",
  "Energia elétrica",
  "Fundo de reserva",
  "Garagem",
  "Gás",
  "Honorários advocatícios",
  "Internet",
  "IPTU",
  "Manutenção e reparos",
  "Multa",
  "Multa rescisória",
  "Reembolso",
  "Saldo anterior",
  "Seguro fiança",
  "Seguro incêndio",
  "Taxa de lixo",
  "Taxa de vistoria",
  "Telefone",
  "Outros",
];

/** O sentido mais comum de cada categoria: a pessoa escolhe a categoria e só confere */
export function sentidoDa(categoria: string): Pick<LancamentoContrato, "debito" | "credito" | "taxaAdm" | "dimob"> {
  if (categoria === "Desconto") return { debito: "locador", credito: "locatario", taxaAdm: true, dimob: true };
  if (categoria === "Manutenção e reparos" || categoria === "Reembolso") return { debito: "locador", credito: "locatario", taxaAdm: false, dimob: false };
  if (categoria === "Aluguel" || categoria === "Garagem") return { debito: "locatario", credito: "locador", taxaAdm: true, dimob: true };
  if (categoria === "Taxa de vistoria" || categoria === "Seguro incêndio" || categoria === "Seguro fiança")
    return { debito: "locatario", credito: "intermediador", taxaAdm: false, dimob: false };
  return { debito: "locatario", credito: "locador", taxaAdm: false, dimob: false };
}

type DePara = Pick<LancamentoFatura, "debito" | "credito" | "valor">;
/** Créditos menos débitos de um lado */
export const saldoDo = (lado: LadoFatura, ls: DePara[]) => arred(ls.reduce((a, l) => a + (l.credito === lado ? l.valor : 0) - (l.debito === lado ? l.valor : 0), 0));

/** O que os lançamentos próprios mudam no total que o locatário paga */
export const lancamentosNoTotal = (c: Pick<Cobranca, "lancamentos">) => arred(-saldoDo("locatario", c.lancamentos ?? []));
/** Total da fatura, mesmo cancelada: aluguel, encargos, extra, lançamentos e o IR que a empresa retém */
export const valorDaFatura = (c: Cobranca) => arred(c.aluguel + c.encargos + c.extra + lancamentosNoTotal(c) - (c.irrf ?? 0));
/** Sobre quanto incide a taxa de administração: o aluguel mais os lançamentos marcados, do lado do locador */
export const baseDaTaxa = (c: Cobranca) =>
  arred(
    Math.max(
      0,
      c.aluguel +
        saldoDo(
          "locador",
          (c.lancamentos ?? []).filter((l) => l.taxaAdm),
        ),
    ),
  );

// ---- lançamentos do contrato: a regra que vira linha na fatura de cada mês ----

const meses = (de: string, ate: string) => (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7));

/** Qual parcela cai neste mês; null quando o lançamento não vale nele */
export function parcelaNoMes(l: LancamentoContrato, comp: string): number | null {
  const n = meses(l.comp, comp);
  if (n < 0 || (l.canceladoDe && comp >= l.canceladoDe)) return null;
  if (l.tipo === "unico") return n === 0 ? 1 : null;
  if (l.tipo === "recorrente") return !l.ate || comp <= l.ate ? n + 1 : null;
  const parcela = (l.parcela || 1) + n;
  return parcela <= (l.parcelas || 1) ? parcela : null;
}

/** Os lançamentos do contrato que caem na fatura deste mês, já em reais */
export function lancamentosDoMes(k: Pick<Contrato, "lancamentos">, comp: string, aluguel: number): LancamentoFatura[] {
  return (k.lancamentos ?? []).flatMap((l) => {
    const n = parcelaNoMes(l, comp);
    const valor = arred(l.emPct ? (aluguel * l.valor) / 100 : l.valor);
    if (n === null || valor <= 0) return [];
    return [
      {
        id: `${l.id}-${comp}`,
        regraId: l.id,
        categoria: l.categoria,
        debito: l.debito,
        credito: l.credito,
        valor,
        ...(l.taxaAdm ? { taxaAdm: true } : {}),
        ...(l.dimob ? { dimob: true } : {}),
        ...(l.tipo === "parcelado" ? { parcela: `${n} de ${l.parcelas || 1}` } : {}),
        ...(l.descricao?.trim() ? { descricao: l.descricao.trim() } : {}),
      },
    ];
  });
}

/** Fatura que ainda pode mudar: não foi paga nem cancelada */
export const emAberto = (c: Pick<Cobranca, "pagoEm" | "cancelada">) => !c.pagoEm && !c.cancelada;

/** Faturas abertas do contrato que mudam com os lançamentos de agora; só as que mudaram voltam, para gravar */
export function aplicarNasAbertas(k: Contrato, cobrancas: Cobranca[]): Cobranca[] {
  return cobrancas
    .filter((c) => c.contratoId === k.id && emAberto(c))
    .flatMap((c) => {
      const novos = lancamentosDoMes(k, c.comp, c.aluguel);
      if (JSON.stringify(novos) === JSON.stringify(c.lancamentos ?? [])) return [];
      const { lancamentos: _, ...resto } = c;
      return [novos.length ? { ...resto, lancamentos: novos } : resto];
    });
}

/** O que impede de salvar o lançamento */
export function faltaNoLancamento(l: LancamentoContrato, cobrancas: Pick<Cobranca, "contratoId" | "comp" | "pagoEm" | "cancelada">[] = [], contratoId = ""): string[] {
  const f: string[] = [];
  if (!l.categoria.trim()) f.push("categoria");
  if (l.debito === l.credito) f.push("De e Para precisam ser diferentes");
  if (!(l.valor > 0)) f.push(l.emPct ? "percentual" : "valor");
  if (l.emPct && l.valor > 100) f.push("o percentual passa de 100%");
  if (!/^\d{4}-\d{2}$/.test(l.comp)) f.push("mês");
  if (l.tipo === "parcelado") {
    if (!((l.parcelas ?? 0) >= 2)) f.push("número de parcelas (2 ou mais)");
    else if ((l.parcela ?? 1) > (l.parcelas ?? 1)) f.push("a primeira parcela passa do total");
  }
  if (l.tipo === "recorrente" && l.ate && l.ate < l.comp) f.push("o último mês vem antes do primeiro");
  const fechada = cobrancas.find((c) => c.contratoId === contratoId && c.comp === l.comp && !emAberto(c));
  if (l.tipo === "unico" && fechada) f.push(`a fatura de ${brComp(l.comp)} já está ${fechada.cancelada ? "cancelada" : "paga"}: escolha outro mês`);
  return f;
}

/** Em uma frase: quando entra e até quando */
export function quandoEntra(l: LancamentoContrato): string {
  if (l.canceladoDe && l.canceladoDe <= l.comp) return "Cancelado";
  const fim = l.canceladoDe ? `, cancelado a partir de ${brComp(l.canceladoDe)}` : "";
  if (l.tipo === "unico") return `Só em ${brComp(l.comp)}${fim}`;
  if (l.tipo === "recorrente") return `Todo mês desde ${brComp(l.comp)}${l.ate ? ` até ${brComp(l.ate)}` : ""}${fim}`;
  const total = l.parcelas || 1;
  const primeira = l.parcela || 1;
  return `${primeira > 1 ? `Parcelas ${primeira} a ${total}` : `${total} parcelas`}, de ${brComp(l.comp)} a ${brComp(maisComp(l.comp, total - primeira))}${fim}`;
}

// ---- a fatura inteira, nas três partes ----

export interface LinhaFatura extends LancamentoFatura {
  /** veio do cálculo (aluguel, taxa, encargos) ou de um lançamento do contrato */
  origem: "calculo" | "lancamento";
}

/**
 * Todas as linhas De/Para da fatura. `r` é o repasse: o já calculado ou, antes da baixa, a prévia. `acrescimo`
 * é a multa e os juros do atraso, que ficam com a Sarto até a regra dizer outra coisa.
 */
export function linhasDaFatura(c: Cobranca, r: Repasse, acrescimo = 0): LinhaFatura[] {
  const l: LinhaFatura[] = [];
  const add = (id: string, categoria: string, debito: LadoFatura, credito: LadoFatura, valor: number, mais: Partial<LinhaFatura> = {}) => {
    if (arred(valor) !== 0) l.push({ id, categoria, debito, credito, valor: arred(valor), origem: "calculo", ...mais });
  };
  add("aluguel", "Aluguel", "locatario", "locador", c.aluguel, { taxaAdm: true, dimob: true });
  add("encargos", "Condomínio e IPTU", "locatario", "intermediador", c.encargos, { descricao: "a Sarto paga as contas" });
  const rescisoria = /^multa rescis/i.test(c.extraMotivo ?? "");
  if (rescisoria) {
    add("rescisoria-dono", "Multa rescisória", "locatario", "locador", c.extra - (r.rescisoriaSarto ?? 0));
    add("rescisoria-sarto", "Multa rescisória, parte da Sarto", "locatario", "intermediador", r.rescisoriaSarto ?? 0);
  } else add("extra", c.extraMotivo?.trim() || "Valor extra", "locatario", "intermediador", c.extra);
  for (const x of c.lancamentos ?? []) l.push({ ...x, origem: "lancamento" });
  add("acrescimo", acrescimo < 0 ? "Recebido a menos" : "Multa e juros do atraso", "locatario", "intermediador", acrescimo);
  add("irrf", "Imposto de renda retido", "locador", "locatario", c.irrf ?? 0, { descricao: "o locatário empresa recolhe" });
  add("inclusos", "Condomínio e IPTU inclusos no aluguel", "locador", "intermediador", r.encargos ?? 0);
  const nomeTaxa = r.tipoTaxa === "captacao" ? "Intermediação (1º aluguel)" : r.tipoTaxa === "renovacao" ? "Administração e renovação" : "Taxa de administração";
  add("taxa", nomeTaxa, "locador", "intermediador", r.taxa, { descricao: `${r.taxaPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` });
  add("bancaria", "Taxa bancária", "locador", "intermediador", r.taxaBancaria ?? 0);
  add("descontos", r.descontoMotivo?.trim() || "Desconto no repasse", "locador", "intermediador", r.descontos);
  return l;
}

/** O que cada parte vê: as linhas dela com sinal (positivo soma para ela) e o total. Do locatário, o total é o que ele paga. */
export function parteDaFatura(lado: LadoFatura, linhas: LinhaFatura[]) {
  const sinal = lado === "locatario" ? -1 : 1;
  const suas = linhas.filter((l) => l.debito === lado || l.credito === lado).map((l) => ({ l, valor: arred(sinal * (l.credito === lado ? l.valor : -l.valor)) }));
  return { linhas: suas, total: arred(suas.reduce((a, x) => a + x.valor, 0)) };
}

/** O extrato do proprietário, linha a linha; a soma é o líquido do repasse */
export function linhasDoExtrato(r: Repasse, c?: Pick<Cobranca, "lancamentos">): [string, number][] {
  const pct = r.taxaPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const meus = (c?.lancamentos ?? []).filter((l) => l.debito === "locador" || l.credito === "locador");
  const l: [string, number][] = [["Aluguel recebido", r.bruto]];
  // os lançamentos da fatura só saem abertos quando ainda somam o que foi para o repasse
  if (meus.length && saldoDo("locador", meus) === (r.lancamentos ?? 0)) for (const x of meus) l.push([nomeDaLinha(x), x.credito === "locador" ? x.valor : -x.valor]);
  else if (r.lancamentos) l.push(["Lançamentos da fatura", r.lancamentos]);
  l.push([r.taxaPct === 100 ? "Intermediação (1º aluguel)" : `Taxa de administração (${pct}%)`, -r.taxa]);
  if (r.encargos) l.push(["Condomínio e IPTU (inclusos no aluguel)", -r.encargos]);
  if (r.irrf) l.push(["Imposto de renda retido pelo inquilino", -r.irrf]);
  if (r.taxaBancaria) l.push(["Taxa bancária", -r.taxaBancaria]);
  if (r.descontos) l.push([r.descontoMotivo || "Descontos", -r.descontos]);
  return l;
}
/** "Manutenção e reparos (2 de 3), torneira" */
export const nomeDaLinha = (l: Pick<LancamentoFatura, "categoria" | "parcela" | "descricao">) =>
  `${l.categoria}${l.parcela ? ` (${l.parcela})` : ""}${l.descricao ? `, ${l.descricao}` : ""}`;

// ---- quando a fatura sai ----

/** A fatura fica pronta para o inquilino N dias antes do vencimento */
export const previsaoDeEmissao = (vencimento: Dia, r: Pick<Regras, "faturaDiasAntes">): Dia => maisDias(vencimento, -Math.max(0, r.faturaDiasAntes));

export type SituacaoEmissao = "agendada" | "emitir";
/** Fatura ainda não gerada: já pode sair ou espera o dia */
export const situacaoEmissao = (vencimento: Dia, r: Pick<Regras, "faturaDiasAntes">, ref: Dia = hoje()): SituacaoEmissao =>
  previsaoDeEmissao(vencimento, r) <= ref ? "emitir" : "agendada";

// ---- mapa: categoria por quem paga e quem recebe ----

export interface LinhaMapa {
  categoria: string;
  /** o que o locatário paga */
  locatario: number;
  locador: number;
  intermediador: number;
}
/** Junta as faturas do mês por categoria. As três colunas de cada linha fecham: o que um paga, os outros recebem. */
export function mapaPorCategoria(faturas: LinhaFatura[][]): { linhas: LinhaMapa[]; total: LinhaMapa } {
  const m = new Map<string, LinhaMapa>();
  for (const l of faturas.flat()) {
    const x = m.get(l.categoria) ?? { categoria: l.categoria, locatario: 0, locador: 0, intermediador: 0 };
    x.locatario = arred(x.locatario - saldoDo("locatario", [l]));
    x.locador = arred(x.locador + saldoDo("locador", [l]));
    x.intermediador = arred(x.intermediador + saldoDo("intermediador", [l]));
    m.set(l.categoria, x);
  }
  const linhas = [...m.values()].sort((a, b) => Math.abs(b.locatario) - Math.abs(a.locatario) || a.categoria.localeCompare(b.categoria));
  const soma = (c: "locatario" | "locador" | "intermediador") => arred(linhas.reduce((a, l) => a + l[c], 0));
  return { linhas, total: { categoria: "Total", locatario: soma("locatario"), locador: soma("locador"), intermediador: soma("intermediador") } };
}

/** Os meses que a pessoa pode escolher para começar um lançamento: três para trás e doze para a frente */
export const mesesParaEscolher = (ref: Dia = hoje()) => Array.from({ length: 16 }, (_, i) => maisComp(competencia(ref), i - 3));

/** Texto do estado da fatura cancelada */
export const textoCancelada = (c: Pick<Cobranca, "cancelada">) =>
  c.cancelada ? `Cancelada em ${br(c.cancelada.em.slice(0, 10))} por ${c.cancelada.por}${c.cancelada.motivo ? `: ${c.cancelada.motivo}` : ""}` : "";
