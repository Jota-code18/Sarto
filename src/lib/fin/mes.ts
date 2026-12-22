import { type Dia, maisComp, maisDias } from "../datas";
import { idDaVez, ocorrencias } from "./compromissos";
import { mesQueConta } from "./lancamentos";
import { ehBanco, GRUPOS_DRE, noResultado, saldoLido } from "./plano";
import type { Compromisso, Conta, Evento, Titulo } from "./tipos";

/**
 * As três visões do mês, cada uma com a sua data (docs: "Três datas e a tela do mês"):
 * - entrou e saiu: pelo dia em que o dinheiro passou no banco;
 * - vence no mês: pelo vencimento dos títulos em aberto;
 * - resultado: pelo mês a que o fato pertence (competência), pago ou não.
 */

const primeiroDia = (mes: string): Dia => `${mes}-01`;
const ultimoDia = (mes: string): Dia => maisDias(primeiroDia(maisComp(mes, 1)), -1);

interface LinhaCaixa {
  eventoId: string;
  data: Dia;
  descricao: string;
  contaId: string;
  /** positivo entrou, negativo saiu */
  valor: number;
  /** de um banco da Sarto para outro */
  transferencia: boolean;
  /** dinheiro de outra pessoa (aluguel do proprietário, sinal) */
  terceiros: boolean;
  /** o mês a que pertence, quando não é este ("ref. nov") */
  referente?: string;
}

export interface Caixa {
  linhas: LinhaCaixa[];
  porConta: { contaId: string; nome: string; entrou: number; saiu: number }[];
  /** só o que é da Sarto: sem transferências e sem dinheiro de terceiros */
  sarto: { entrou: number; saiu: number };
  terceiros: { entrou: number; saiu: number };
}

/** O que entrou e saiu de cada banco no mês (o saldo de partida não conta como entrada) */
export function entrouSaiu(eventos: Evento[], contas: Conta[], mes: string): Caixa {
  const porId = new Map(contas.map((c) => [c.id, c]));
  const linhas: LinhaCaixa[] = [];
  for (const e of eventos) {
    // a abertura é o saldo de partida, não dinheiro que entrou
    if (e.data.slice(0, 7) !== mes || e.tipo === "abertura") continue;
    const bancos = e.partidas.filter((p) => {
      const c = porId.get(p.contaId);
      return !!c && ehBanco(c);
    });
    if (!bancos.length) continue;
    const outras = e.partidas.filter((p) => !bancos.includes(p));
    const transferencia = outras.length === 0;
    const terceiros = outras.length > 0 && outras.every((p) => porId.get(p.contaId)?.tipo === "terceiros");
    for (const p of bancos)
      linhas.push({
        eventoId: e.id,
        data: e.data,
        descricao: e.descricao,
        contaId: p.contaId,
        valor: p.valor,
        transferencia,
        terceiros,
        ...(e.referente ? { referente: e.referente } : e.competencia !== mes ? { referente: e.competencia } : {}),
      });
  }
  linhas.sort((a, b) => a.data.localeCompare(b.data) || a.eventoId.localeCompare(b.eventoId));
  const porConta = contas.filter(ehBanco).map((c) => {
    const ls = linhas.filter((l) => l.contaId === c.id);
    return {
      contaId: c.id,
      nome: c.nome,
      entrou: ls.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0),
      saiu: ls.filter((l) => l.valor < 0).reduce((a, l) => a - l.valor, 0),
    };
  });
  const soma = (ls: LinhaCaixa[]) => ({
    entrou: ls.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0),
    saiu: ls.filter((l) => l.valor < 0).reduce((a, l) => a - l.valor, 0),
  });
  return { linhas, porConta, sarto: soma(linhas.filter((l) => !l.transferencia && !l.terceiros)), terceiros: soma(linhas.filter((l) => l.terceiros)) };
}

export interface Vencimentos {
  pagar: Titulo[];
  receber: Titulo[];
  /** em aberto de meses anteriores: ficam numa faixa própria, no topo */
  atrasados: Titulo[];
  totais: { pagar: number; receber: number; atrasadoPagar: number; atrasadoReceber: number };
}

/** O que vence no mês e o que ficou para trás. Nada de mês futuro aparece aqui. O que espera outro título não está atrasado. */
export function venceNoMes(titulos: Titulo[], mes: string, espera: ReadonlySet<string> = new Set()): Vencimentos {
  const abertos = titulos.filter((t) => t.situacao === "aberto").sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const doMes = abertos.filter((t) => t.vencimento.slice(0, 7) === mes);
  const atrasados = abertos.filter((t) => t.vencimento < primeiroDia(mes) && !espera.has(t.id));
  const total = (ts: Titulo[]) => ts.reduce((a, t) => a + t.valor, 0);
  const pagar = doMes.filter((t) => t.lado === "pagar");
  const receber = doMes.filter((t) => t.lado === "receber");
  return {
    pagar,
    receber,
    atrasados,
    totais: {
      pagar: total(pagar),
      receber: total(receber),
      atrasadoPagar: total(atrasados.filter((t) => t.lado === "pagar")),
      atrasadoReceber: total(atrasados.filter((t) => t.lado === "receber")),
    },
  };
}

interface LinhaResultado {
  contaId: string;
  nome: string;
  grupo: string;
  /** já pago ou recebido */
  realizado: number;
  /** ainda em aberto */
  previsto: number;
  /** meses de origem quando parte do valor é de antes ("ref. nov") */
  referentes: string[];
}

export interface Resultado {
  receitas: LinhaResultado[];
  despesas: LinhaResultado[];
  totais: { receitas: number; despesas: number; resultado: number; realizado: number; previsto: number };
}

const ordemGrupo = (g: string) => {
  const i = (GRUPOS_DRE as readonly string[]).indexOf(g);
  return i < 0 ? GRUPOS_DRE.length : i;
};

/**
 * Resultado do mês pela competência: o que já aconteceu (livro) e o que está em aberto (títulos).
 * Dinheiro de terceiros, transferência e devolução de empréstimo não entram: não são receita nem despesa.
 */
export function resultadoDoMes(eventos: Evento[], titulos: Titulo[], contas: Conta[], mes: string, fechadoAte?: string): Resultado {
  const porId = new Map(contas.map((c) => [c.id, c]));
  const linhas = new Map<string, LinhaResultado>();
  const somar = (contaId: string, valor: number, campo: "realizado" | "previsto", referente?: string) => {
    const c = porId.get(contaId);
    if (!c || !noResultado(c)) return;
    const l = linhas.get(contaId) ?? { contaId, nome: c.nome, grupo: c.grupo, realizado: 0, previsto: 0, referentes: [] };
    l[campo] += saldoLido(c, valor);
    if (referente && !l.referentes.includes(referente)) l.referentes.push(referente);
    linhas.set(contaId, l);
  };
  for (const e of eventos) if (e.competencia === mes) for (const p of e.partidas) somar(p.contaId, p.valor, "realizado", e.referente);
  for (const t of titulos) {
    if (t.situacao !== "aberto") continue;
    const m = mesQueConta(t.competencia, fechadoAte);
    if (m.competencia !== mes) continue;
    // título a pagar debita a conta (despesa cresce); a receber credita (receita cresce)
    for (const p of t.partes) somar(p.contaId, t.lado === "pagar" ? p.valor : -p.valor, "previsto", m.referente);
  }
  const todas = [...linhas.values()].sort((a, b) => ordemGrupo(a.grupo) - ordemGrupo(b.grupo) || b.realizado + b.previsto - (a.realizado + a.previsto));
  const receitas = todas.filter((l) => porId.get(l.contaId)?.natureza === "receita");
  const despesas = todas.filter((l) => porId.get(l.contaId)?.natureza === "despesa");
  const soma = (ls: LinhaResultado[], campo?: "realizado" | "previsto") => ls.reduce((a, l) => a + (campo ? l[campo] : l.realizado + l.previsto), 0);
  return {
    receitas,
    despesas,
    totais: {
      receitas: soma(receitas),
      despesas: soma(despesas),
      resultado: soma(receitas) - soma(despesas),
      realizado: soma(receitas, "realizado") - soma(despesas, "realizado"),
      previsto: soma(receitas, "previsto") - soma(despesas, "previsto"),
    },
  };
}

/** Saldo de cada conta, como a pessoa lê, até uma data (inclusive) */
export function saldos(eventos: Evento[], contas: Conta[], ate?: Dia): Map<string, number> {
  const soma = new Map<string, number>();
  for (const e of eventos) {
    if (ate && e.data > ate) continue;
    for (const p of e.partidas) soma.set(p.contaId, (soma.get(p.contaId) ?? 0) + p.valor);
  }
  return new Map(contas.map((c) => [c.id, saldoLido(c, soma.get(c.id) ?? 0)]));
}

export interface MesPrevisto {
  mes: string;
  aEntrar: number;
  aSair: number;
  /** saldo dos bancos no fim do mês, se tudo for pago e recebido no vencimento */
  saldo: number;
}

/**
 * Próximos meses: títulos em aberto e as vezes dos compromissos que ainda não viraram título.
 * O atrasado entra no primeiro mês. É a única tela que mostra o futuro.
 */
export function previsao(compromissos: Compromisso[], titulos: Titulo[], saldoInicial: number, deMes: string, meses: number): MesPrevisto[] {
  const ate = ultimoDia(maisComp(deMes, meses - 1));
  const ja = new Set(titulos.filter((t) => t.compromissoId && t.vez).map((t) => idDaVez(t.compromissoId as string, t.vez as number)));
  const fluxos = [
    ...titulos.filter((t) => t.situacao === "aberto").map((t) => ({ mes: t.vencimento.slice(0, 7) < deMes ? deMes : t.vencimento.slice(0, 7), lado: t.lado, valor: t.valor })),
    ...compromissos.flatMap((c) =>
      ocorrencias(c, ate)
        .filter((v) => !ja.has(idDaVez(c.id, v.vez)) && v.vencimento >= primeiroDia(deMes))
        .map((v) => ({ mes: v.vencimento.slice(0, 7), lado: c.lado, valor: v.valor })),
    ),
  ];
  let saldo = saldoInicial;
  return Array.from({ length: meses }, (_, i) => {
    const mes = maisComp(deMes, i);
    const doMes = fluxos.filter((f) => f.mes === mes);
    const aEntrar = doMes.filter((f) => f.lado === "receber").reduce((a, f) => a + f.valor, 0);
    const aSair = doMes.filter((f) => f.lado === "pagar").reduce((a, f) => a + f.valor, 0);
    saldo += aEntrar - aSair;
    return { mes, aEntrar, aSair, saldo };
  });
}
