import { type Dia, diaNoMes, diasEntre, maisComp, maisDias } from "./datas";
import type { ContaPagar, Frequencia, Repete, Serie } from "./tipos";

/**
 * Contas fixas, recorrentes e parceladas, no jeito do Aloed e do JetImob: cada vez é uma conta
 * própria, criada antes do vencimento, para aparecer no fluxo de caixa. A série tem fim (N vezes)
 * ou não tem; sem fim, as próximas vão nascendo até HORIZONTE dias à frente.
 */
export const FREQUENCIAS: { id: Frequencia; nome: string }[] = [
  { id: "semanal", nome: "Semanal" },
  { id: "quinzenal", nome: "Quinzenal" },
  { id: "mensal", nome: "Mensal" },
  { id: "bimestral", nome: "Bimestral" },
  { id: "trimestral", nome: "Trimestral" },
  { id: "semestral", nome: "Semestral" },
  { id: "anual", nome: "Anual" },
];
const DIAS: Partial<Record<Frequencia, number>> = { semanal: 7, quinzenal: 15 };
const MESES: Partial<Record<Frequencia, number>> = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
/** Até onde as contas de uma série sem fim já existem: três meses à frente */
const HORIZONTE = 92;
/** Teto de vezes geradas de uma só vez (10 anos de mensal) */
const TETO = 120;

export const ehFrequencia = (x: unknown): x is Frequencia => FREQUENCIAS.some((f) => f.id === x);
export const nomeFrequencia = (f: Frequencia) => FREQUENCIAS.find((x) => x.id === f)?.nome ?? f;

/** k vezes depois de `venc`. Nas de mês, o dia âncora manda: 31/01 → 28/02 → 31/03 */
export function depois(venc: Dia, f: Frequencia, k = 1, dia = Number(venc.slice(8))): Dia {
  const d = DIAS[f];
  if (d) return maisDias(venc, d * k);
  return diaNoMes(maisComp(venc.slice(0, 7), (MESES[f] ?? 1) * k), dia);
}

const meses = (de: string, ate: string) => (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7));
/** O mês de referência anda junto, com a mesma distância do vencimento */
function competenciaJunto(base: Pick<ContaPagar, "competencia" | "vencimento">, venc: Dia) {
  if (!base.competencia) return undefined;
  return maisComp(venc.slice(0, 7), meses(base.vencimento.slice(0, 7), base.competencia));
}

/** Id da vez n: a primeira fica com o id da série; as outras, id fixo (criar duas vezes não duplica) */
const idDaVez = (serie: string, n: number) => (n === 1 ? serie : `${serie}-${n}`);

/** A conta da vez seguinte, a partir da última: sem pagamento, aprovação, anexos nem conferência */
function proxima(ultima: ContaPagar & { serie: Serie }): ContaPagar {
  const s = ultima.serie;
  const vencimento = depois(ultima.vencimento, s.freq, 1, s.dia);
  const { pagoEm: _p, aprovada: _a, quitadaPor: _q, anexos: _x, conferidaCom: _c, baixa: _b, descontadoEm: _d, documento: _n, repasseDe: _r, estimado: _e, ...resto } = ultima;
  return {
    ...resto,
    id: idDaVez(s.id, s.n + 1),
    vencimento,
    competencia: competenciaJunto(ultima, vencimento),
    ...(resto.descontar ? { descontar: { de: resto.descontar.de, nome: resto.descontar.nome } } : {}),
    ...(s.variavel ? { estimado: true } : {}),
    serie: { ...s, n: s.n + 1, fim: undefined },
  };
}

/**
 * Transforma a conta na primeira vez de uma série e cria as seguintes: todas, quando tem fim;
 * até o horizonte, quando não tem.
 */
export function criarSerie(c: ContaPagar, freq: Frequencia, ref: Dia, o: { vezes?: number; variavel?: boolean } = {}): ContaPagar[] {
  const de = o.vezes && o.vezes > 0 ? Math.min(TETO, Math.floor(o.vezes)) : undefined;
  const serie: Serie = { id: c.id, n: 1, freq, ...(de ? { de } : {}), ...(MESES[freq] ? { dia: Number(c.vencimento.slice(8)) } : {}), ...(o.variavel ? { variavel: true } : {}) };
  const primeira: ContaPagar & { serie: Serie } = { ...c, repete: freq, recorrente: true, parcela: undefined, serie };
  return [primeira, ...seguintes(primeira, maisDias(ref, HORIZONTE))];
}

/** As vezes que faltam depois da última: até o fim da série ou, sem fim, até a data */
function seguintes(ultima: ContaPagar & { serie: Serie }, ate: Dia): ContaPagar[] {
  const novas: ContaPagar[] = [];
  let u = ultima;
  while (!u.serie.fim && novas.length < TETO && (u.serie.de ? u.serie.n < u.serie.de : depois(u.vencimento, u.serie.freq, 1, u.serie.dia) <= ate)) {
    u = proxima(u) as ContaPagar & { serie: Serie };
    novas.push(u);
  }
  return novas;
}

const daSerie = (c: ContaPagar): c is ContaPagar & { serie: Serie } => !!c.serie;
/** A última vez de cada série (a de maior n) */
function ultimas(contas: ContaPagar[]) {
  const m = new Map<string, ContaPagar & { serie: Serie }>();
  for (const c of contas.filter(daSerie)) {
    const u = m.get(c.serie.id);
    if (!u || c.serie.n > u.serie.n) m.set(c.serie.id, c);
  }
  return m;
}

/** Séries sem fim que chegaram perto do fim do que já existe: as próximas vezes, até o horizonte */
export function completarSeries(contas: ContaPagar[], ref: Dia): ContaPagar[] {
  return [...ultimas(contas).values()].flatMap((u) => (u.serie.de ? [] : seguintes(u, maisDias(ref, HORIZONTE))));
}

/** As contas da mesma série (ou do mesmo parcelamento) que vêm depois desta e ainda não foram pagas */
export function proximasDaMesma(c: ContaPagar, contas: ContaPagar[]): ContaPagar[] {
  if (c.serie) {
    const s = c.serie;
    return contas.filter((x) => x.serie?.id === s.id && x.serie.n > s.n && !x.pagoEm);
  }
  if (c.parcela) {
    const p = c.parcela;
    return contas.filter((x) => x.parcela?.grupo === p.grupo && x.parcela.n > p.n && !x.pagoEm);
  }
  return [];
}

/** O que "esta e as próximas" leva junto: quem, o quê, o valor e onde */
const CAMPOS = [
  "fornecedor",
  "pessoaId",
  "descricao",
  "categoria",
  "valor",
  "centroCusto",
  "secao",
  "contaBancaria",
  "forma",
  "formaReceber",
  "corretorId",
  "vendaId",
  "contratoId",
  "doc",
  "obs",
] as const;

/**
 * Editar "esta e as próximas": o que mudou nesta conta vai para as seguintes ainda não pagas.
 * Mudar o dia do vencimento muda o dia das seguintes; o valor de uma que varia vira a nova estimativa.
 */
export function aplicarNasProximas(antes: ContaPagar, depoisDe: ContaPagar, contas: ContaPagar[]): ContaPagar[] {
  const mudou = CAMPOS.filter((k) => antes[k] !== depoisDe[k]);
  const variavel = depoisDe.serie?.variavel !== antes.serie?.variavel;
  const dias = diasEntre(antes.vencimento, depoisDe.vencimento);
  if (!mudou.length && !variavel && !dias) return [];
  const novoDia = Number(depoisDe.vencimento.slice(8));
  return proximasDaMesma(antes, contas).map((x) => {
    const n: ContaPagar = { ...x };
    for (const k of mudou) (n as unknown as Record<string, unknown>)[k] = depoisDe[k];
    if (n.serie && depoisDe.serie && variavel) n.serie = { ...n.serie, variavel: depoisDe.serie.variavel };
    if (n.serie && !n.serie.variavel) delete n.estimado;
    if (dias) {
      const mes = !!(n.serie && MESES[n.serie.freq]) || !!n.parcela;
      n.vencimento = mes ? diaNoMes(x.vencimento.slice(0, 7), novoDia) : maisDias(x.vencimento, dias);
      if (n.serie?.dia) n.serie = { ...n.serie, dia: novoDia };
      if (x.competencia) n.competencia = x.competencia;
    }
    return n;
  });
}

/**
 * Chegou o valor de verdade de uma conta que varia: ela deixa de ser estimada e as próximas
 * estimadas passam a usar esse valor.
 */
export function confirmarValor(c: ContaPagar, contas: ContaPagar[]): ContaPagar[] {
  if (!c.serie?.variavel) return [];
  return proximasDaMesma(c, contas)
    .filter((x) => x.estimado && x.valor !== c.valor)
    .map((x) => ({ ...x, valor: c.valor }));
}

/**
 * Excluir numa série. "Só esta" tira só ela; se era a última que existe de uma série sem fim, a
 * conta fixa acaba na anterior (antes, a seguinte nascia e a conta parecia só mudar de mês).
 * "Esta e as próximas": saem esta e as seguintes não pagas, e a série termina na anterior que ficou.
 */
export function excluirDaSerie(c: ContaPagar, contas: ContaPagar[], escopo: "esta" | "proximas"): { remover: string[]; salvar: ContaPagar[] } {
  const s = c.serie;
  if (escopo === "proximas") {
    const sai = [c.id, ...proximasDaMesma(c, contas).map((x) => x.id)];
    const ficam = contas.filter((x) => !sai.includes(x.id) && ((s && x.serie?.id === s.id) || (c.parcela && x.parcela?.grupo === c.parcela.grupo)));
    const ultima = ficam.sort((a, b) => (b.serie?.n ?? b.parcela?.n ?? 0) - (a.serie?.n ?? a.parcela?.n ?? 0))[0];
    const fecha = ultima?.serie ? [{ ...ultima, serie: { ...ultima.serie, fim: true } }] : [];
    return { remover: sai, salvar: fecha };
  }
  if (!s || s.de || s.fim) return { remover: [c.id], salvar: [] };
  if (ultimas(contas).get(s.id)?.id !== c.id) return { remover: [c.id], salvar: [] };
  // a última que existe: excluir é encerrar a conta fixa na anterior, nunca empurrar para o mês seguinte
  return excluirDaSerie(c, contas, "proximas");
}

/** Divide o valor (ou repete o valor de cada parcela) em N vezes, na frequência escolhida */
export function parcelar(c: ContaPagar, n: number, o: { freq?: Frequencia; porParcela?: boolean } = {}): ContaPagar[] {
  const freq = o.freq ?? "mensal";
  const de = Math.max(1, Math.min(TETO, Math.floor(n) || 1));
  const total = Math.round(Math.abs(c.valor) * 100) * (o.porParcela ? de : 1);
  const base = Math.floor(total / de);
  return Array.from({ length: de }, (_, i) => {
    const vencimento = depois(c.vencimento, freq, i);
    return {
      ...c,
      id: i === 0 ? c.id : `${c.id}-p${i + 1}`,
      valor: (i === de - 1 ? total - base * (de - 1) : base) / 100,
      vencimento,
      competencia: competenciaJunto(c, vencimento),
      repete: "parcelada" as const,
      recorrente: false,
      serie: undefined,
      parcela: { n: i + 1, de, grupo: c.id },
    };
  });
}

/** Como a repetição aparece na lista: "parcela 2/10", "mensal 3/12", "mensal, sem fim" */
export function rotuloRepeticao(c: Pick<ContaPagar, "serie" | "parcela" | "repete" | "estimado">): string {
  if (c.parcela) return `parcela ${c.parcela.n}/${c.parcela.de}`;
  if (c.serie) {
    const f = nomeFrequencia(c.serie.freq).toLowerCase();
    return [c.serie.de ? `${f} ${c.serie.n}/${c.serie.de}` : `${f}, conta fixa`, c.estimado && "valor estimado"].filter(Boolean).join(" · ");
  }
  return ehFrequencia(c.repete) ? nomeFrequencia(c.repete).toLowerCase() : "";
}

/** O tipo de repetição de uma conta, para a tela */
export const modoDe = (repete: Repete | undefined) => (repete === "parcelada" ? "parcelada" : ehFrequencia(repete) ? "recorrente" : "unica");
