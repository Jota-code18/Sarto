import { competencia, type Dia } from "../datas";
import { depois } from "../recorrencia";
import type { Compromisso, Parte, Titulo } from "./tipos";

/**
 * Compromissos: o que se repete ou se parcela. As vezes futuras não são gravadas: são calculadas
 * aqui e só viram título quando o mês delas abre. Por isso dezembro nunca mostra conta de 2027.
 */

/** Teto de vezes calculadas de uma só vez (10 anos de mensal) */
export const TETO_VEZES = 120;
const CONTA_JUROS_EMPRESTIMO = "juros-emprestimo";

export interface Vez {
  vez: number;
  vencimento: Dia;
  competencia: string;
  valor: number;
  partes: Parte[];
}

export interface LinhaPrice {
  vez: number;
  juros: number;
  amortizacao: number;
  /** quanto ainda se deve depois desta parcela */
  saldo: number;
}

/** Valor presente de n parcelas iguais à taxa i */
const presente = (parcela: number, n: number, i: number) => (i === 0 ? parcela * n : (parcela * (1 - (1 + i) ** -n)) / i);

/**
 * Taxa mensal de um empréstimo de parcelas fixas (tabela Price), a partir de quanto entrou, do
 * valor da parcela e de quantas são. Sem juros quando as parcelas somam o que entrou.
 */
export function taxaPrice(principal: number, parcela: number, n: number): number {
  if (!(principal > 0) || !(parcela > 0) || !Number.isInteger(n) || n < 1) throw new Error("Empréstimo precisa de valor, parcela e número de parcelas");
  if (parcela * n < principal) throw new Error("As parcelas somam menos do que entrou: confira os valores");
  if (parcela * n === principal) return 0;
  let baixo = 0;
  let alto = 1;
  for (let k = 0; k < 200; k++) {
    const meio = (baixo + alto) / 2;
    if (presente(parcela, n, meio) > principal) baixo = meio;
    else alto = meio;
  }
  return (baixo + alto) / 2;
}

/** Cada parcela dividida em juros (despesa) e amortização (dívida paga); a última zera a dívida */
export function tabelaPrice(principal: number, parcela: number, n: number): LinhaPrice[] {
  const i = taxaPrice(principal, parcela, n);
  const linhas: LinhaPrice[] = [];
  let saldo = principal;
  for (let vez = 1; vez <= n; vez++) {
    let juros = Math.round(saldo * i);
    let amortizacao = parcela - juros;
    if (vez === n || amortizacao > saldo) {
      amortizacao = saldo;
      juros = Math.max(0, parcela - saldo);
    }
    saldo -= amortizacao;
    linhas.push({ vez, juros, amortizacao, saldo });
  }
  return linhas;
}

/** Como o valor de uma vez se divide entre as contas */
export function partesDaVez(c: Pick<Compromisso, "contaId" | "valor" | "principal" | "vezes">, vez: number): Parte[] {
  if (!c.principal || !c.vezes) return [{ contaId: c.contaId, valor: c.valor }];
  const linha = tabelaPrice(c.principal, c.valor, c.vezes)[vez - 1];
  if (!linha) throw new Error(`O empréstimo não tem a parcela ${vez}`);
  const partes = [
    { contaId: c.contaId, valor: linha.amortizacao },
    { contaId: CONTA_JUROS_EMPRESTIMO, valor: linha.juros },
  ];
  return partes.filter((p) => p.valor > 0);
}

/** As vezes de um compromisso até uma data (inclusive), da vez `de` em diante */
export function ocorrencias(c: Compromisso, ate: Dia, de = 1): Vez[] {
  const dia = c.dia ?? Number(c.inicio.slice(8, 10));
  const lista: Vez[] = [];
  for (let vez = Math.max(1, de); vez <= TETO_VEZES; vez++) {
    if (c.vezes && vez > c.vezes) break;
    const vencimento = depois(c.inicio, c.freq, vez - 1, dia);
    if (vencimento > ate || (c.encerradoEm && vencimento > c.encerradoEm)) break;
    lista.push({ vez, vencimento, competencia: competencia(vencimento), valor: c.valor, partes: partesDaVez(c, vez) });
  }
  return lista;
}

/** Id da vez: o mesmo sempre, então gerar duas vezes não duplica */
export const idDaVez = (compromissoId: string, vez: number) => `${compromissoId}.${vez}`;

/** A vez vira título: já nasce aprovada quando o compromisso foi aprovado */
function tituloDaVez(c: Compromisso, v: Vez): Titulo {
  return {
    id: idDaVez(c.id, v.vez),
    lado: c.lado,
    descricao: c.descricao,
    area: c.area,
    ...(c.quem ? { quem: c.quem } : {}),
    valor: v.valor,
    partes: v.partes,
    vencimento: v.vencimento,
    competencia: v.competencia,
    situacao: "aberto",
    compromissoId: c.id,
    vez: v.vez,
    ...(c.aprovado ? { aprovado: c.aprovado } : {}),
  };
}

/**
 * Os títulos que faltam criar até uma data (o fim do mês aberto): as vezes que já venceram ou
 * vencem até lá e ainda não existem. Nada de futuro distante.
 */
export function titulosAGerar(compromissos: Compromisso[], existentes: Pick<Titulo, "compromissoId" | "vez">[], ate: Dia): Titulo[] {
  const ja = new Set(existentes.filter((t) => t.compromissoId && t.vez).map((t) => idDaVez(t.compromissoId as string, t.vez as number)));
  return compromissos.flatMap((c) =>
    ocorrencias(c, ate)
      .filter((v) => !ja.has(idDaVez(c.id, v.vez)))
      .map((v) => tituloDaVez(c, v)),
  );
}
