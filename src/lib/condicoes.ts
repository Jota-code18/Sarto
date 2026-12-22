import { br, competencia, type Dia, diasEntre, maisComp, maisDias, maisMeses } from "./datas";
import { arred, brl } from "./formato";
import type { Contrato, FaixaAluguel } from "./tipos";

/**
 * Contrato atípico: carência, aluguel escalonado e reajuste adiado. O nº do aluguel conta a partir
 * da primeira cobrança (no antecipado, a da assinatura) e é também o mês de vigência que ele paga.
 */
type Base = Pick<Contrato, "inicio" | "pagamento" | "aluguel" | "faixas" | "carencia">;

/** Competência do 1º aluguel: no vencido, o mês seguinte ao início; no antecipado, o próprio mês */
export const primeiraComp = (k: Pick<Contrato, "inicio" | "pagamento">) => (k.pagamento === "antecipado" ? competencia(k.inicio) : maisComp(competencia(k.inicio), 1));

/** Nº do aluguel de uma competência: o 1º é o da primeira cobrança */
export function numeroDoAluguel(k: Pick<Contrato, "inicio" | "pagamento">, comp: string) {
  const p = primeiraComp(k);
  return (Number(comp.slice(0, 4)) - Number(p.slice(0, 4))) * 12 + Number(comp.slice(5, 7)) - Number(p.slice(5, 7)) + 1;
}

/** Valor do aluguel nº n pela faixa, sem olhar a carência; sem faixa, o do contrato */
function valorDaFaixa(k: Pick<Contrato, "aluguel" | "faixas">, n: number) {
  const f = (k.faixas ?? []).filter((x) => x.aPartirDoMes <= n).sort((a, b) => b.aPartirDoMes - a.aPartirDoMes)[0];
  return f ? f.aluguel : k.aluguel;
}

/** O que se cobra de aluguel no nº n: zero na carência */
const aluguelDoMes = (k: Base, n: number) => (k.carencia?.includes(n) ? 0 : valorDaFaixa(k, n));
export const aluguelDaComp = (k: Base, comp: string) => aluguelDoMes(k, numeroDoAluguel(k, comp));

/** Mês de vigência em que cai o dia: o 1º vai do início à véspera do mesmo dia do mês seguinte */
function mesDoContrato(k: Pick<Contrato, "inicio">, dia: Dia) {
  // contrato que ainda não tem a data de início: vale o 1º aluguel
  if (!k.inicio) return 1;
  let n = 1;
  while (n < 1200 && maisMeses(k.inicio, n) <= dia) n++;
  return n;
}

/** Aluguel que vale num dia (a carência não zera: é o valor do contrato naquele mês) */
export const aluguelVigente = (k: Pick<Contrato, "inicio" | "aluguel" | "faixas">, dia: Dia) => (k.faixas?.length ? valorDaFaixa(k, mesDoContrato(k, dia)) : k.aluguel);

/** O último valor do contrato: é dele que a renovação parte */
export const aluguelNoFim = (k: Pick<Contrato, "inicio" | "fim" | "aluguel" | "faixas">) => (k.faixas?.length && k.fim ? aluguelVigente(k, maisDias(k.fim, -1)) : k.aluguel);

/** Tem algo preenchido no bloco Condições especiais (o aluguel escalonado fica ao lado do aluguel) */
export const temCondicoes = (k: Pick<Contrato, "carencia" | "primeiroReajuste" | "indiceSubstituto" | "multaSemAviso">) =>
  !!(k.carencia?.length || k.primeiroReajuste || k.indiceSubstituto || k.multaSemAviso);

/** Outro valor de aluguel no contrato: um ano depois do último; o 1º valor é o campo Aluguel */
export const maisUmValor = (fs: FaixaAluguel[]): FaixaAluguel[] => [...fs, { aPartirDoMes: Math.max(1, ...fs.map((f) => f.aPartirDoMes)) + 12, aluguel: 0 }];

/** O que falta no escalonado para cobrar certo: valor em branco não gera cobrança e nº repetido deixa dúvida de qual vale */
export function faltaNasFaixas(fs: FaixaAluguel[] = []): string[] {
  const ns = fs.map((f) => f.aPartirDoMes);
  return [
    ...fs.filter((f) => !(f.aluguel > 0)).map((f) => `valor do aluguel a partir do nº ${f.aPartirDoMes}`),
    ...[...new Set(ns.filter((n, i) => ns.indexOf(n) !== i))].map((n) => `um valor só a partir do aluguel nº ${n}`),
  ];
}

/** Quantos aluguéis o contrato tem; 0 enquanto não há início e fim */
export const totalDeAlugueis = (k: Pick<Contrato, "inicio" | "fim">) => (k.inicio && k.fim > k.inicio ? mesDoContrato(k, maisDias(k.fim, -1)) : 0);

/** Próxima mudança de valor do escalonado, a partir de um dia */
export function proximaFaixa(k: Pick<Contrato, "inicio" | "fim" | "faixas">, ref: Dia): { em: Dia; aluguel: number } | null {
  if (!k.faixas?.length || !k.inicio) return null;
  const n = mesDoContrato(k, ref);
  const f = k.faixas.filter((x) => x.aPartirDoMes > n).sort((a, b) => a.aPartirDoMes - b.aPartirDoMes)[0];
  if (!f) return null;
  const em = maisMeses(k.inicio, f.aPartirDoMes - 1);
  return em < k.fim ? { em, aluguel: f.aluguel } : null;
}

/** 1ª competência com aluguel de verdade: é ela que fica com a Sarto (1º aluguel) */
export function primeiraCompPaga(k: Base) {
  let n = 1;
  while (n < 1200 && k.carencia?.includes(n)) n++;
  return maisComp(primeiraComp(k), n - 1);
}

/**
 * Soma dos aluguéis do dia da saída até o fim, respeitando faixas e carência: cada mês inteiro conta
 * um aluguel e o mês da saída, a parte que falta dele. Sem condição especial, é o aluguel vezes os
 * dias que faltam sobre 30, como sempre foi.
 */
export function alugueisRestantes(k: Base & Pick<Contrato, "fim">, saida: Dia) {
  if (saida >= k.fim) return 0;
  if (!k.faixas?.length && !k.carencia?.length) return arred((k.aluguel * diasEntre(saida, k.fim)) / 30);
  let total = 0;
  let n = mesDoContrato(k, saida);
  let d = saida;
  while (d < k.fim && n < 1200) {
    const comeco = maisMeses(k.inicio, n - 1);
    const fimMes = maisMeses(k.inicio, n);
    const ate = [fimMes, k.fim].sort()[0];
    total += (aluguelDoMes(k, n) * diasEntre(d, ate)) / Math.max(1, diasEntre(comeco, fimMes));
    d = ate;
    n++;
  }
  return arred(total);
}

/** O que o bloco Condições especiais edita: vale para o contrato e para a ficha do card no funil */
export type Condicoes = Pick<Contrato, "carencia" | "faixas" | "primeiroReajuste" | "indiceSubstituto" | "avisoPrevioDias" | "multaSemAviso">;

/** Só as condições preenchidas, para levar da ficha do card ao contrato sem campo vazio */
export function condicoesDe(x: Condicoes): Condicoes {
  const c: Condicoes = {};
  if (x.carencia?.length) c.carencia = [...x.carencia];
  if (x.faixas?.length) c.faixas = x.faixas.map((f) => ({ ...f }));
  if (x.primeiroReajuste) c.primeiroReajuste = x.primeiroReajuste;
  if (x.indiceSubstituto) c.indiceSubstituto = x.indiceSubstituto;
  if (x.avisoPrevioDias) c.avisoPrevioDias = x.avisoPrevioDias;
  if (x.multaSemAviso) c.multaSemAviso = x.multaSemAviso;
  return c;
}

/** As condições em frases, para a ficha que vai ao jurídico */
export function textoCondicoes(x: Condicoes): string[] {
  const l: string[] = [];
  if (x.carencia?.length) l.push(`Carência: aluguel nº ${x.carencia.join(", ")}`);
  if (x.faixas?.length)
    l.push(
      `Aluguel escalonado: ${[...x.faixas]
        .sort((a, b) => a.aPartirDoMes - b.aPartirDoMes)
        .map((f) => `a partir do nº ${f.aPartirDoMes}, ${brl(f.aluguel)}`)
        .join("; ")}`,
    );
  if (x.primeiroReajuste) l.push(`Primeiro reajuste em ${br(x.primeiroReajuste)}`);
  if (x.indiceSubstituto) l.push(`Índice substituto: ${x.indiceSubstituto}`);
  if (x.multaSemAviso) l.push(`Sem aviso prévio: multa de ${x.multaSemAviso} ${x.multaSemAviso === 1 ? "aluguel" : "aluguéis"}`);
  return l;
}

export interface TrechoCronograma {
  de: number;
  ate: number;
  /** dia em que o trecho começa */
  desde: Dia;
  aluguel: number;
  carencia: boolean;
}

/** O contrato inteiro em trechos: carência, cada faixa e o que vale até o fim */
export function cronograma(k: Base & Pick<Contrato, "fim">): TrechoCronograma[] {
  const total = totalDeAlugueis(k);
  const out: TrechoCronograma[] = [];
  for (let n = 1; n <= total; n++) {
    const carencia = !!k.carencia?.includes(n);
    const aluguel = aluguelDoMes(k, n);
    const ult = out[out.length - 1];
    if (ult && ult.carencia === carencia && ult.aluguel === aluguel) ult.ate = n;
    else out.push({ de: n, ate: n, desde: maisMeses(k.inicio, n - 1), aluguel, carencia });
  }
  return out;
}

/**
 * Valor novo num contrato, a partir de um dia. No escalonado ele vira mais uma faixa: o campo Aluguel
 * continua sendo o 1º valor e os valores já combinados para depois ficam (reajuste). Na renovação começa
 * outro período: `fimDasFaixas` tira o que estava combinado dali em diante.
 */
export function comNovoAluguel<K extends Pick<Contrato, "inicio" | "aluguel" | "faixas">>(k: K, aluguel: number, desde: Dia, fimDasFaixas = false): K {
  if (!k.faixas?.length) return { ...k, aluguel };
  const n = mesDoContrato(k, desde);
  const depois = fimDasFaixas ? [] : k.faixas.filter((f) => f.aPartirDoMes > n);
  return { ...k, faixas: [...k.faixas.filter((f) => f.aPartirDoMes < n), { aPartirDoMes: n, aluguel }, ...depois].sort((a, b) => a.aPartirDoMes - b.aPartirDoMes) };
}

/** Lê "2" ou "2, 3" ou "2 a 4" como os nº dos aluguéis em carência */
export function lerCarencia(t: string): number[] {
  const out = new Set<number>();
  for (const parte of t.split(/[,;]/)) {
    const m = /^\s*(\d{1,3})\s*(?:a|-|até)\s*(\d{1,3})\s*$/i.exec(parte);
    if (m) for (let i = Number(m[1]); i <= Math.min(Number(m[2]), Number(m[1]) + 120); i++) i > 0 && out.add(i);
    else {
      const n = Number(parte.trim());
      if (Number.isInteger(n) && n > 0 && n < 1200) out.add(n);
    }
  }
  return [...out].sort((a, b) => a - b);
}
