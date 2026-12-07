import type { Dia } from "./datas";
import { CONTAS_BANCARIAS, centroDe, competenciaDe, ehTransitoria, grupoDe, secaoDe, tipoDe } from "./financeiro";
import { novoId } from "./formato";
import type { ContaPagar, Lancamento, Secao } from "./tipos";

/**
 * Caixa da Sarto (issue #75): saldo por conta bancária, transferência entre contas, fluxo de
 * caixa e DRE. Tudo em centavos por dentro, para a soma não perder um centavo.
 */
const cent = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100);
const reais = (c: number) => c / 100;
export const CATEGORIA_TRANSFERENCIA = "Transferência entre contas";
export const SEM_CONTA = "Sem conta informada";

/** Saldo de cada conta: o inicial informado em Configurações mais o que entrou e saiu */
export function saldosPorConta(lancamentos: Lancamento[], iniciais: Record<string, number> = {}) {
  const contas = [...new Set([...CONTAS_BANCARIAS, ...Object.keys(iniciais), ...lancamentos.map((l) => l.conta).filter((c): c is string => !!c)])];
  const saldo = new Map(contas.map((c) => [c, cent(iniciais[c] ?? 0)]));
  let semConta = 0;
  for (const l of lancamentos) {
    if (l.conta) saldo.set(l.conta, (saldo.get(l.conta) ?? 0) + cent(l.valor));
    else semConta += cent(l.valor);
  }
  const linhas = contas.map((conta) => ({ conta, saldo: reais(saldo.get(conta) ?? 0) }));
  if (semConta) linhas.push({ conta: SEM_CONTA, saldo: reais(semConta) });
  return { linhas, total: reais(linhas.reduce((a, l) => a + cent(l.saldo), 0)) };
}

/** Transferência entre contas: dois lançamentos que se apontam e ficam fora do resultado */
export function transferir(de: string, para: string, valor: number, dia: Dia, obs = ""): [Lancamento, Lancamento] | null {
  const v = reais(Math.abs(cent(valor)));
  if (!de || !para || de === para || v <= 0) return null;
  const sai = novoId();
  const entra = novoId();
  const base = { data: dia, categoria: CATEGORIA_TRANSFERENCIA, origem: "manual" as const, secao: "geral" as const };
  const texto = (x: string) => [x, obs.trim()].filter(Boolean).join(": ");
  return [
    { ...base, id: sai, valor: -v, conta: de, transferencia: entra, descricao: texto(`Transferência para ${para}`) },
    { ...base, id: entra, valor: v, conta: para, transferencia: sai, descricao: texto(`Transferência de ${de}`) },
  ];
}

const ehTransferencia = (l: Lancamento) => !!l.transferencia || l.categoria === CATEGORIA_TRANSFERENCIA;

/** Dinheiro que só passa pela Sarto (aluguel do proprietário, condomínio, IPTU, sinal): fica fora do resultado */
export const ehDeTerceiros = (l: Lancamento) => !ehTransferencia(l) && ehTransitoria(l.categoria, l.valor < 0 ? "pagar" : "receber", secaoDe(l));

export interface PorCategoria {
  categoria: string;
  valor: number;
}
export interface ResultadoDoCaixa {
  receitas: number;
  despesas: number;
  resultado: number;
  /** o que entrou e saiu, mas era de outra pessoa */
  terceiros: { entrou: number; saiu: number };
  /** o que mudou de uma conta da Sarto para outra */
  transferido: number;
  porCategoria: { receitas: PorCategoria[]; despesas: PorCategoria[] };
}

/**
 * Resultado do mês pelo caixa: só o que é da Sarto, pela data em que entrou ou saiu. Dinheiro de
 * terceiros e transferência entre contas aparecem à parte, para o caixa fechar com o banco.
 */
export function resultadoDoCaixa(lancamentos: Lancamento[], mes: string): ResultadoDoCaixa {
  const doMes = lancamentos.filter((l) => l.data.slice(0, 7) === mes);
  const soma = (xs: Lancamento[]) => xs.reduce((a, l) => a + Math.abs(cent(l.valor)), 0);
  const proprios = doMes.filter((l) => !ehTransferencia(l) && !ehDeTerceiros(l));
  const terceiros = doMes.filter(ehDeTerceiros);
  const porCategoria = (xs: Lancamento[]) =>
    [...xs.reduce((m, l) => m.set(l.categoria || "Sem categoria", (m.get(l.categoria || "Sem categoria") ?? 0) + Math.abs(cent(l.valor))), new Map<string, number>())]
      .map(([categoria, v]) => ({ categoria, valor: reais(v) }))
      .sort((a, b) => b.valor - a.valor);
  const entram = proprios.filter((l) => l.valor > 0);
  const saem = proprios.filter((l) => l.valor < 0);
  const receitas = soma(entram);
  const despesas = soma(saem);
  return {
    receitas: reais(receitas),
    despesas: reais(despesas),
    resultado: reais(receitas - despesas),
    terceiros: { entrou: reais(soma(terceiros.filter((l) => l.valor > 0))), saiu: reais(soma(terceiros.filter((l) => l.valor < 0))) },
    transferido: reais(soma(doMes.filter((l) => ehTransferencia(l) && l.valor > 0))),
    porCategoria: { receitas: porCategoria(entram), despesas: porCategoria(saem) },
  };
}

export interface ExtratoDaConta {
  abertura: number;
  linhas: { l: Lancamento; saldo: number }[];
  entrou: number;
  saiu: number;
  fechamento: number;
}

/**
 * Uma conta bancária no mês, como no extrato do banco: saldo de abertura, cada linha com o saldo
 * depois dela e o saldo no fim. Vale para todas as seções e conta as transferências, porque o banco
 * conta. SEM_CONTA junta o que foi lançado sem conta.
 */
export function extratoDaConta(lancamentos: Lancamento[], conta: string, mes: string, inicial = 0): ExtratoDaConta {
  const daConta = lancamentos.filter((l) => (conta === SEM_CONTA ? !l.conta : l.conta === conta));
  let saldo = cent(inicial) + daConta.filter((l) => l.data.slice(0, 7) < mes).reduce((a, l) => a + cent(l.valor), 0);
  const abertura = saldo;
  let entrou = 0;
  let saiu = 0;
  const linhas = daConta
    .filter((l) => l.data.slice(0, 7) === mes)
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((l) => {
      const v = cent(l.valor);
      saldo += v;
      if (v > 0) entrou += v;
      else saiu -= v;
      return { l, saldo: reais(saldo) };
    });
  return { abertura: reais(abertura), linhas, entrou: reais(entrou), saiu: reais(saiu), fechamento: reais(saldo) };
}

export interface MesDoFluxo {
  mes: string;
  entrou: number;
  saiu: number;
  /** contas em aberto com vencimento no mês */
  aEntrar: number;
  aSair: number;
  /** saldo no fim do mês: o realizado e, dali em diante, o previsto */
  saldo: number;
}

/**
 * Fluxo de caixa por mês: o que entrou e saiu de fato (lançamentos) e o que está para entrar e
 * sair (contas em aberto). Transferência entre contas não muda o caixa e fica de fora.
 */
export function fluxoDeCaixa(contas: ContaPagar[], lancamentos: Lancamento[], meses: string[], saldoInicial = 0): MesDoFluxo[] {
  if (!meses.length) return [];
  const validos = lancamentos.filter((l) => !ehTransferencia(l));
  let saldo = cent(saldoInicial) + validos.filter((l) => l.data.slice(0, 7) < meses[0]).reduce((a, l) => a + cent(l.valor), 0);
  const abertas = contas.filter((c) => !c.pagoEm);
  return meses.map((mes) => {
    const doMes = validos.filter((l) => l.data.slice(0, 7) === mes);
    const entrou = doMes.filter((l) => l.valor > 0).reduce((a, l) => a + cent(l.valor), 0);
    const saiu = doMes.filter((l) => l.valor < 0).reduce((a, l) => a - cent(l.valor), 0);
    const vence = abertas.filter((c) => c.vencimento.slice(0, 7) === mes);
    const aEntrar = vence.filter((c) => tipoDe(c) === "receber").reduce((a, c) => a + cent(Math.abs(c.valor)), 0);
    const aSair = vence.filter((c) => tipoDe(c) === "pagar").reduce((a, c) => a + cent(Math.abs(c.valor)), 0);
    saldo += entrou - saiu + aEntrar - aSair;
    return { mes, entrou: reais(entrou), saiu: reais(saiu), aEntrar: reais(aEntrar), aSair: reais(aSair), saldo: reais(saldo) };
  });
}

export type Regime = "caixa" | "competencia";
export interface LinhaDre {
  categoria: string;
  grupo: string;
  /** 12 meses, de janeiro a dezembro */
  meses: number[];
  total: number;
}
export interface Dre {
  receitas: LinhaDre[];
  despesas: LinhaDre[];
  totalReceitas: number[];
  totalDespesas: number[];
  resultado: number[];
}

interface Item {
  mes: number;
  categoria: string;
  tipo: "pagar" | "receber";
  secao: Secao;
  centro: string;
  valor: number;
}

/**
 * DRE gerencial do ano. Regime de caixa: o que foi pago e recebido, pela data. Regime de
 * competência: as contas pelo mês a que pertencem, pagas ou não, e os lançamentos avulsos pela
 * data. Transitórias e transferências ficam de fora; o filtro de centro de custo e de seção é opcional.
 */
export function dre(contas: ContaPagar[], lancamentos: Lancamento[], ano: string, regime: Regime, filtro: { centro?: string; secao?: Secao } = {}): Dre {
  const itens: Item[] = [];
  const doLanc = (l: Lancamento): Item => ({
    mes: Number(l.data.slice(5, 7)) - 1,
    categoria: l.categoria,
    tipo: l.valor < 0 ? "pagar" : "receber",
    secao: secaoDe(l),
    centro: centroDe(l),
    valor: cent(Math.abs(l.valor)),
  });
  if (regime === "caixa") {
    for (const l of lancamentos) if (l.data.startsWith(ano) && !ehTransferencia(l)) itens.push(doLanc(l));
  } else {
    const ids = new Set(contas.map((c) => c.id));
    for (const c of contas) {
      const comp = competenciaDe(c);
      if (!comp.startsWith(ano)) continue;
      itens.push({
        mes: Number(comp.slice(5, 7)) - 1,
        categoria: c.categoria,
        tipo: tipoDe(c),
        secao: secaoDe(c),
        centro: centroDe(c),
        valor: cent(c.baixa?.total ?? Math.abs(c.valor)),
      });
    }
    for (const l of lancamentos) if (l.data.startsWith(ano) && !ehTransferencia(l) && !(l.contaId && ids.has(l.contaId))) itens.push(doLanc(l));
  }
  const linhas = (tipo: "pagar" | "receber") => {
    const mapa = new Map<string, LinhaDre>();
    for (const i of itens) {
      if (i.tipo !== tipo || ehTransitoria(i.categoria, i.tipo, i.secao)) continue;
      if (filtro.centro && i.centro !== filtro.centro) continue;
      if (filtro.secao && i.secao !== filtro.secao) continue;
      const nome = i.categoria || "Sem categoria";
      const l = mapa.get(nome) ?? { categoria: nome, grupo: grupoDe(nome, tipo, i.secao), meses: Array(12).fill(0), total: 0 };
      l.meses[i.mes] += i.valor;
      l.total += i.valor;
      mapa.set(nome, l);
    }
    return [...mapa.values()].map((l) => ({ ...l, meses: l.meses.map(reais), total: reais(l.total) })).sort((a, b) => a.grupo.localeCompare(b.grupo) || b.total - a.total);
  };
  const receitas = linhas("receber");
  const despesas = linhas("pagar");
  const somaMes = (ls: LinhaDre[]) => Array.from({ length: 12 }, (_, m) => reais(ls.reduce((a, l) => a + cent(l.meses[m]), 0)));
  const totalReceitas = somaMes(receitas);
  const totalDespesas = somaMes(despesas);
  return { receitas, despesas, totalReceitas, totalDespesas, resultado: totalReceitas.map((r, m) => reais(cent(r) - cent(totalDespesas[m]))) };
}
