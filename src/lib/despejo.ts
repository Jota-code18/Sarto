import { type Dia, diasEntre, hoje, maisDias, maisMeses } from "./datas";
import { emAtraso, nomeConta } from "./encargos";
import { emAberto } from "./fatura";
import { arred, semAcento, soDigitos } from "./formato";
import { acrescimos, intermediacao, tipoGarantia, totalCobranca } from "./locacao";
import type { Cobranca, ContaInquilino, Contrato, Dados, DesfechoDespejo, Despejo, EnvioNotificacao, Feito, MeioNotificacao, MotivoDespejo, Regras } from "./tipos";

/**
 * Ação de despejo, da notificação à saída. Prazos da Lei 8.245/1991, conferidos no Planalto em 23/12/2026, contados
 * em dias corridos: é a data mais cedo. O começo da contagem e os dias úteis quem confirma é a advogada, que anota a
 * data certa como prazo do caso.
 */

/** Quem entra com a ação, por padrão (decisão da Sarto em 23/12/2026); troca em cada caso */
const ADVOGADO_PADRAO = "Gabi";

export const MOTIVOS: Record<MotivoDespejo, string> = {
  falta_pagamento: "Falta de pagamento",
  fim_prazo: "Fim do prazo do contrato",
  garantia: "Contrato sem garantia nova",
  infracao: "Quebra de regra do contrato",
  outro: "Outro motivo",
};

export const DESFECHOS: Record<DesfechoDespejo, string> = {
  pagou: "Dívida paga antes da ação",
  quitou_juizo: "Dívida quitada dentro da ação",
  acordo: "Acordo cumprido",
  desocupou: "Imóvel desocupado",
  desistiu: "Sarto ou proprietário desistiu",
};

export type EtapaDespejo = "aberto" | "notificado" | "acordo" | "acao" | "citado" | "sentenca" | "desocupado" | "encerrado";
export const ETAPAS_DESPEJO: Record<EtapaDespejo, string> = {
  aberto: "Caso aberto",
  notificado: "Notificado",
  acordo: "Acordo firmado",
  acao: "Ação proposta",
  citado: "Citado",
  sentenca: "Sentença dada",
  desocupado: "Imóvel desocupado",
  encerrado: "Encerrado",
};

/** A etapa sai das datas preenchidas: ninguém precisa mudar as duas coisas */
export function etapaDe(d: Despejo): EtapaDespejo {
  if (d.fim) return "encerrado";
  if (d.desocupadoEm) return "desocupado";
  if (d.sentencaEm) return "sentenca";
  if (d.citadoEm) return "citado";
  if (d.ajuizadaEm) return "acao";
  if (d.acordoEm) return "acordo";
  if (d.notificadoEm) return "notificado";
  return "aberto";
}

export const novoDespejo = (id: string, contratoId = "", dia: Dia = hoje()): Despejo => ({
  id,
  contratoId,
  motivo: "falta_pagamento",
  abertoEm: dia,
  advogado: ADVOGADO_PADRAO,
  custas: 0,
  custasDe: "",
  honorariosPct: 10,
  prazos: [],
  andamentos: [],
  obs: "",
});

/** Contrato com caso aberto: os e-mails automáticos de cobrança param, para não falar outra coisa que a advogada */
export const emDespejo = (contratoId: string, despejos: readonly Pick<Despejo, "contratoId" | "fim">[]) => despejos.some((d) => d.contratoId === contratoId && !d.fim);

// ---- notificação ----

export const MEIOS: Record<MeioNotificacao, string> = {
  ar: "Carta com AR",
  cartorio: "Cartório",
  email: "E-mail",
  whatsapp: "WhatsApp",
  maos: "Em mãos",
};
/** Dias para pagar que a notificação dá, se o caso não disser outro (padrão da Sarto em 23/12/2026) */
const PRAZO_NOTIFICACAO = 10;
export const prazoDias = (d: Pick<Despejo, "prazoDias">) => d.prazoDias || PRAZO_NOTIFICACAO;

const chegou = (e: EnvioNotificacao) => (e.meio === "maos" ? e.em : e.recebidaEm) || undefined;
/** O primeiro recebimento provado */
const recebidaEm = (d: Pick<Despejo, "envios">) => (d.envios ?? []).flatMap((e) => chegou(e) ?? []).sort()[0];
const respostaDe = (d: Pick<Despejo, "notificadoEm" | "prazoDias">) => (d.notificadoEm ? maisDias(d.notificadoEm, prazoDias(d)) : undefined);
/** O inquilino está notificado quando recebe: a data e o prazo do caso seguem os envios. O que foi digitado em Dados vale mais. */
export function seguirEnvios(antes: Despejo, n: Despejo): Despejo {
  const segueData = (antes.notificadoEm || undefined) === recebidaEm(antes);
  const seguePrazo = !antes.respostaAte || antes.respostaAte === respostaDe(antes);
  const m = segueData ? { ...n, notificadoEm: recebidaEm(n) } : n;
  return seguePrazo ? { ...m, respostaAte: respostaDe(m) } : m;
}
/** Mandada e ainda sem prova de que chegou: o último envio */
export const aguardaRecebimento = (d: Pick<Despejo, "envios" | "notificadoEm">): Dia | undefined =>
  d.notificadoEm
    ? undefined
    : (d.envios ?? [])
        .map((e) => e.em)
        .filter(Boolean)
        .sort()
        .at(-1);

// ---- débito ----

interface LinhaDebito {
  id: string;
  comp: string;
  vencimento: Dia;
  valor: number;
  dias: number;
  multa: number;
  juros: number;
  total: number;
}
interface ContaDebito {
  id: string;
  nome: string;
  comp: string;
  vencimento?: Dia;
  /** sem valor registrado em Encargos, a conta aparece mas não soma */
  valor?: number;
}
export interface Debito {
  linhas: LinhaDebito[];
  contas: ContaDebito[];
  valor: number;
  multa: number;
  juros: number;
  faturas: number;
  totalContas: number;
  /** faturas e, se o caso marcar, as contas do imóvel */
  total: number;
}

/** O cálculo discriminado que a ação pede (art. 62, I): cada fatura vencida, com a multa e os juros do contrato até o dia */
export function debitoDoContrato(k: Contrato, cobrancas: Cobranca[], contas: ContaInquilino[], comContas = false, ref: Dia = hoje()): Debito {
  const linhas = cobrancas
    .filter((c) => c.contratoId === k.id && emAberto(c) && c.vencimento < ref && totalCobranca(c) > 0)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .map((c): LinhaDebito => {
      const { dias, multa, juros, total } = acrescimos(c, k, ref);
      return { id: c.id, comp: c.comp, vencimento: c.vencimento, valor: totalCobranca(c), dias, multa, juros, total };
    });
  const doImovel = emAtraso([k], contas, ref)
    .filter((e) => e.quem === "inquilino")
    .map((e): ContaDebito => ({ id: `${e.comp}-${e.tipo}`, nome: nomeConta(e.tipo), comp: e.comp, vencimento: e.det.vencimento, valor: e.det.valor || undefined }));
  const soma = (f: (l: LinhaDebito) => number) => arred(linhas.reduce((a, l) => a + f(l), 0));
  const faturas = soma((l) => l.total);
  const totalContas = arred(doImovel.reduce((a, c) => a + (c.valor ?? 0), 0));
  return {
    linhas,
    contas: doImovel,
    valor: soma((l) => l.valor),
    multa: soma((l) => l.multa),
    juros: soma((l) => l.juros),
    faturas,
    totalContas,
    total: arred(faturas + (comContas ? totalContas : 0)),
  };
}

/** O que o inquilino deposita para encerrar a ação: a dívida, as custas e os honorários sobre a dívida (art. 62, II) */
export function paraQuitar(d: Pick<Despejo, "custas" | "honorariosPct">, divida: number) {
  const honorarios = arred((divida * d.honorariosPct) / 100);
  return { honorarios, custas: d.custas, total: arred(divida + honorarios + d.custas) };
}

// ---- prazos ----

export interface PrazoCaso {
  id: string;
  nome: string;
  em: Dia;
  /** de onde vem a data; sem ela, foi alguém que anotou */
  base?: string;
  feito?: Feito;
}

/** Com base no art. 9º (dívida ou quebra do contrato) ou com mais de 4 meses entre citação e sentença, a saída é em 15 dias (art. 63, § 1º) */
export function diasParaSair(d: Pick<Despejo, "motivo" | "citadoEm" | "sentencaEm" | "diasSaida">): 15 | 30 {
  if (d.diasSaida) return d.diasSaida === "15" ? 15 : 30;
  if (d.motivo === "falta_pagamento" || d.motivo === "infracao") return 15;
  if (d.citadoEm && d.sentencaEm && d.sentencaEm > maisMeses(d.citadoEm, 4)) return 15;
  return 30;
}

/** Os prazos que as datas do caso criam, mais os anotados à mão, do mais perto ao mais longe */
export function prazosDoCaso(d: Despejo): PrazoCaso[] {
  const p: PrazoCaso[] = [];
  const add = (id: string, nome: string, em: Dia, base?: string) => p.push({ id, nome, em, base, feito: d.cumpridos?.[id] });

  // a resposta à notificação deixa de importar quando há acordo ou ação
  if (d.notificadoEm && !d.acordoEm && !d.ajuizadaEm) {
    const daLei = d.motivo === "garantia" ? "art. 40, parágrafo único" : d.motivo === "fim_prazo" ? "arts. 46, § 2º, e 57" : "";
    if (d.respostaAte)
      add("resposta", "Resposta à notificação", d.respostaAte, d.respostaAte === respostaDe(d) ? `${prazoDias(d)} dias do recebimento` : "Data escrita na notificação");
    else if (daLei) add("resposta", d.motivo === "garantia" ? "Nova garantia do inquilino" : "Saída pedida na notificação", maisDias(d.notificadoEm, 30), `30 dias, ${daLei}`);
  }
  if (d.motivo === "falta_pagamento" && d.citadoEm && !d.sentencaEm) {
    add("quitar", "Inquilino pode quitar a dívida até", maisDias(d.citadoEm, 15), "15 dias da citação, art. 62, II");
    if (d.complementoEm) add("completar", "Inquilino pode completar o depósito até", maisDias(d.complementoEm, 10), "10 dias da intimação, art. 62, III");
  }
  if (d.intimadoSaidaEm && !d.desocupadoEm) {
    const n = diasParaSair(d);
    add("sair", "Saída voluntária do imóvel", maisDias(d.intimadoSaidaEm, n), `${n} dias da notificação do despejo, art. 63`);
  }
  if (d.fiadorSaiuEm) add("fiador", "Fiador responde pela dívida até", maisDias(d.fiadorSaiuEm, 120), "120 dias do aviso, art. 40, X");
  for (const x of d.prazos) if (x.em) p.push({ id: x.id, nome: x.nome.trim() || "Prazo sem nome", em: x.em, feito: d.cumpridos?.[x.id] });
  return p.sort((a, b) => a.em.localeCompare(b.em));
}

/** Caso encerrado não tem prazo a cumprir */
export const prazosAbertos = (d: Despejo) => (d.fim ? [] : prazosDoCaso(d).filter((p) => !p.feito));

// ---- regras do caso ----

/** O inquilino só encerra uma ação pagando se não fez isso nos 24 meses antes desta (art. 62, parágrafo único) */
export function quitouAntes(d: Despejo, despejos: Despejo[], contratos: Pick<Contrato, "id" | "inquilino">[], ref: Dia = hoje()): Dia | null {
  const inq = (id: string) => contratos.find((k) => k.id === id)?.inquilino;
  const eu = inq(d.contratoId);
  const mesmo = (x: Despejo) => {
    if (x.contratoId === d.contratoId) return true;
    const outro = inq(x.contratoId);
    if (!eu || !outro) return false;
    const [a, b] = [soDigitos(eu.doc), soDigitos(outro.doc)];
    // sem CPF nos dois, o nome igual já é motivo para conferir
    return a && b ? a === b : !!eu.nome.trim() && semAcento(eu.nome.trim()) === semAcento(outro.nome.trim());
  };
  const acao = d.ajuizadaEm ?? ref;
  const antes = despejos
    .filter((x) => x.id !== d.id && d.contratoId && x.fim?.como === "quitou_juizo" && mesmo(x))
    .map((x) => x.fim?.em ?? "")
    .filter((em) => em && em <= acao && maisMeses(em, 24) >= acao)
    .sort();
  return antes.at(-1) ?? null;
}

/** Liminar para sair em 15 dias, com caução de 3 aluguéis (art. 59, § 1º). Nos outros casos a ação segue sem ela. */
export function liminar(motivo: MotivoDespejo, k: Pick<Contrato, "garantiaTipo" | "garantia" | "finalidade">): { cabe: boolean; texto: string } {
  const CAUCAO = "com depósito de 3 aluguéis de caução";
  if (motivo === "garantia") return { cabe: true, texto: `Se a garantia nova não veio em 30 dias, dá para pedir liminar de saída em 15 dias, ${CAUCAO}.` };
  if (motivo === "fim_prazo" && k.finalidade === "residencial")
    return { cabe: false, texto: "O contrato é residencial: pelo fim do prazo, a liminar só cabe em imóvel não residencial ou locação por temporada." };
  if (motivo === "fim_prazo") return { cabe: true, texto: `Só para imóvel não residencial, com a ação proposta em até 30 dias do fim do prazo ou da notificação, ${CAUCAO}.` };
  if (motivo !== "falta_pagamento") return { cabe: false, texto: "A lei não prevê liminar para este motivo." };
  const g = tipoGarantia(k);
  if (g === "sem") return { cabe: true, texto: `Contrato sem garantia: dá para pedir liminar de saída em 15 dias, ${CAUCAO}.` };
  if (!g) return { cabe: false, texto: "O contrato não diz qual é a garantia. Sem garantia, daria para pedir liminar: complete o contrato antes." };
  return { cabe: false, texto: "O contrato tem garantia: por falta de pagamento, a liminar só cabe se ela acabou." };
}

const ORDEM: [keyof Despejo, string][] = [
  ["notificadoEm", "notificação"],
  ["ajuizadaEm", "ação"],
  ["citadoEm", "citação"],
  ["sentencaEm", "sentença"],
  ["intimadoSaidaEm", "ordem de saída"],
  ["desocupadoEm", "desocupação"],
];
/** O que está fora do lugar no caso: data antes da anterior, etapa pulada, número errado */
export function conferirDespejo(d: Despejo, ref: Dia = hoje()): string[] {
  const f: string[] = [];
  const datas = ORDEM.map(([k, nome]) => ({ nome, em: d[k] as Dia | undefined })).filter((x) => x.em) as { nome: string; em: Dia }[];
  for (const [i, x] of datas.entries()) {
    if (x.em > ref) f.push(`A data de ${x.nome} está no futuro`);
    const antes = datas[i - 1];
    if (antes && x.em < antes.em) f.push(`A data de ${x.nome} é anterior à de ${antes.nome}`);
  }
  if (d.envios?.some((e) => e.em > ref || (chegou(e) ?? "") > ref)) f.push("Um envio da notificação está com data no futuro");
  if (d.envios?.some((e) => (chegou(e) ?? e.em) < e.em)) f.push("Uma notificação consta como recebida antes de ser enviada");
  if (d.citadoEm && !d.ajuizadaEm) f.push("Falta a data em que a ação foi proposta");
  if (d.ajuizadaEm && !d.processo?.trim()) f.push("Falta o número do processo");
  if (d.processo?.trim() && !processoValido(d.processo)) f.push("O número do processo não confere: revise os 20 dígitos");
  return f;
}

// ---- número do processo ----

/** 0000000-00.0000.0.00.0000, o padrão do CNJ; aceita colado com ou sem pontos */
export function mascaraProcesso(t: string): string {
  const n = soDigitos(t);
  return n.length === 20 ? `${n.slice(0, 7)}-${n.slice(7, 9)}.${n.slice(9, 13)}.${n[13]}.${n.slice(14, 16)}.${n.slice(16)}` : t.trim();
}
/** Dígito do CNJ (Resolução 65/2008): o número com o dígito no fim deixa resto 1 na divisão por 97 */
export function processoValido(t: string): boolean {
  const n = soDigitos(t);
  return n.length === 20 && BigInt(n.slice(0, 7) + n.slice(9) + n.slice(7, 9)) % 97n === 1n;
}

/** Como o caso é gravado: linhas em branco saem e o número do processo fica no padrão */
export const arrumarDespejo = (d: Despejo): Despejo => ({
  ...d,
  ...(d.processo === undefined ? {} : { processo: mascaraProcesso(d.processo) }),
  prazos: d.prazos.filter((p) => p.em || p.nome.trim()),
  andamentos: d.andamentos.filter((a) => a.texto.trim()).sort((a, b) => b.em.localeCompare(a.em)),
});

// ---- quem notificar ----

export interface ParaNotificar {
  k: Contrato;
  dias: number;
  desde: Dia;
  total: number;
  /** o caso já aberto que ainda não tem a data da notificação */
  caso?: Despejo;
  /** mandada neste dia, falta a prova de que chegou */
  enviada?: Dia;
}
/** Contratos com aluguel vencido há tantos dias (Configurações) e ainda sem notificação, do atraso maior ao menor */
export function paraNotificar(d: Pick<Dados, "contratos" | "cobrancas" | "despejos">, r: Pick<Regras, "notificarDias">, ref: Dia = hoje()): ParaNotificar[] {
  const casos = (d.despejos ?? []).filter((x) => !x.fim);
  // depois de notificado, o caso segue pelos prazos dele; quem já saiu do imóvel não recebe notificação de novo
  const segue = new Set([...casos.filter((x) => etapaDe(x) !== "aberto"), ...(d.despejos ?? []).filter((x) => x.fim?.como === "desocupou")].map((x) => x.contratoId));
  return d.contratos
    .filter((k) => k.status !== "encerrado" && !intermediacao(k) && !segue.has(k.id))
    .flatMap((k): ParaNotificar[] => {
      const { linhas, total } = debitoDoContrato(k, d.cobrancas, [], false, ref);
      const dias = linhas.length ? diasEntre(linhas[0].vencimento, ref) : 0;
      const caso = casos.find((x) => x.contratoId === k.id);
      return linhas.length && dias >= r.notificarDias ? [{ k, dias, desde: linhas[0].vencimento, total, caso, enviada: caso && aguardaRecebimento(caso) }] : [];
    })
    .sort((a, b) => b.dias - a.dias);
}
