import { br, competencia, type Dia, diasEntre, maisComp, maisDias, maisMeses } from "./datas";
import { arred, brl } from "./formato";
import type { Contrato } from "./tipos";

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
export function mesDoContrato(k: Pick<Contrato, "inicio">, dia: Dia) {
  let n = 1;
  while (n < 1200 && maisMeses(k.inicio, n) <= dia) n++;
  return n;
}

/** Aluguel que vale num dia (a carência não zera: é o valor do contrato naquele mês) */
export const aluguelVigente = (k: Pick<Contrato, "inicio" | "aluguel" | "faixas">, dia: Dia) => (k.faixas?.length ? valorDaFaixa(k, mesDoContrato(k, dia)) : k.aluguel);

export const temCondicoes = (k: Pick<Contrato, "faixas" | "carencia" | "primeiroReajuste">) => !!(k.faixas?.length || k.carencia?.length || k.primeiroReajuste);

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
  if (!k.inicio || !k.fim || k.fim <= k.inicio) return [];
  const total = mesDoContrato(k, maisDias(k.fim, -1));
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

/** Reajuste ou renovação num contrato escalonado: o valor novo vira a faixa dali em diante */
export function comNovoAluguel<K extends Pick<Contrato, "inicio" | "aluguel" | "faixas">>(k: K, aluguel: number, desde: Dia): K {
  if (!k.faixas?.length) return { ...k, aluguel };
  const n = mesDoContrato(k, desde);
  return { ...k, aluguel, faixas: [...k.faixas.filter((f) => f.aPartirDoMes < n), { aPartirDoMes: n, aluguel }] };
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
