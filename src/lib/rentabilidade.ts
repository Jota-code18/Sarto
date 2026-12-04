import { maisComp } from "./datas";
import { secaoDe } from "./financeiro";
import { arred } from "./formato";
import { totalCobranca } from "./locacao";
import type { Cobranca, Contrato, Lancamento, Regras, Repasse } from "./tipos";

/**
 * Visão interna da locação (issue #64): receitas da Sarto na locação menos os custos diretos.
 * Receita: taxa de administração e 1º aluguel (dos repasses), a parte da Sarto em multa e juros
 * (das cobranças pagas com acréscimo) e o que mais for lançado na seção locação do financeiro.
 * Custo: o que saiu na seção locação, como o salário da Verônica, as tarifas do Asaas e a vistoria.
 * A locação não paga parte do escritório. Aluguel e repasse só passam pela Sarto: não contam.
 */
export const RECEITA_ADM = "Taxa de administração";
export const RECEITA_PRIMEIRO = "1º aluguel e intermediação";
export const RECEITA_MULTA = "Multa e juros (parte da Sarto)";
const PASSAGEM = new Set(["Repasse a proprietário", "Aluguel", "Locação", "Aluguel recebido"]);
/** linha do extrato ainda sem categoria: fica de fora até alguém classificar */
const SEM_CATEGORIA = new Set(["", "Outros"]);

interface Item {
  nome: string;
  valor: number;
  origem: string;
}
export interface Resultado {
  comp: string;
  receitas: Item[];
  custos: Item[];
  receita: number;
  custo: number;
  resultado: number;
  /** resultado ÷ receita, em %; sem receita, null */
  margem: number | null;
  /** o que está na seção locação sem categoria e por isso não entrou */
  semCategoria: { qtd: number; valor: number };
  temSalario: boolean;
  porContrato: { contratoId: string; imovel: string; proprietario: string; adm: number; primeiro: number; multa: number; total: number }[];
}

interface Base {
  contratos: Contrato[];
  cobrancas: Cobranca[];
  repasses: Repasse[];
  lancamentos: Lancamento[];
}

const somar = (xs: number[]) => arred(xs.reduce((a, x) => a + x, 0));

export function resultadoLocacao(d: Base, r: Pick<Regras, "parteSartoMulta">, comp: string): Resultado {
  const reps = d.repasses.filter((x) => x.comp === comp);
  const acrescimo = (c: Cobranca) => Math.max(0, (c.valorPago ?? 0) - totalCobranca(c));
  const cobs = d.cobrancas.filter((c) => c.comp === comp && c.pagoEm && acrescimo(c) > 0);
  const parte = Math.max(0, Math.min(100, r.parteSartoMulta || 0)) / 100;
  const lan = d.lancamentos.filter((l) => secaoDe(l) === "locacao" && l.data.startsWith(comp));
  const manual = (cat: string) => somar(lan.filter((l) => l.valor > 0 && l.categoria === cat).map((l) => l.valor));

  const porContrato = new Map<string, Resultado["porContrato"][number]>();
  const doContrato = (id: string) => {
    const k = d.contratos.find((x) => x.id === id);
    const linha = porContrato.get(id) ?? {
      contratoId: id,
      imovel: k?.imovel ?? "Contrato não encontrado",
      proprietario: k?.proprietario.nome ?? "",
      adm: 0,
      primeiro: 0,
      multa: 0,
      total: 0,
    };
    porContrato.set(id, linha);
    return linha;
  };
  for (const x of reps) {
    const l = doContrato(x.contratoId);
    if (x.tipoTaxa === "captacao" || (!x.tipoTaxa && x.taxaPct >= 100)) l.primeiro = arred(l.primeiro + x.taxa);
    else l.adm = arred(l.adm + x.taxa);
    // a parte da Sarto na multa rescisória (a do proprietário foi no repasse)
    if (x.rescisoriaSarto) l.multa = arred(l.multa + x.rescisoriaSarto);
  }
  for (const c of cobs) {
    const l = doContrato(c.contratoId);
    l.multa = arred(l.multa + acrescimo(c) * parte);
  }
  for (const l of porContrato.values()) l.total = arred(l.adm + l.primeiro + l.multa);

  const linhas = [...porContrato.values()];
  const auto = {
    [RECEITA_ADM]: somar(linhas.map((l) => l.adm)),
    [RECEITA_PRIMEIRO]: somar(linhas.map((l) => l.primeiro)),
    [RECEITA_MULTA]: somar(linhas.map((l) => l.multa)),
  };
  const receitas: Item[] = [];
  // o que vem dos repasses e das cobranças manda; sem eles no mês, vale o que foi lançado à mão
  for (const [nome, v] of Object.entries(auto)) {
    if (v > 0) receitas.push({ nome, valor: v, origem: nome === RECEITA_MULTA ? "cobranças pagas com atraso" : "repasses" });
    else if (manual(nome) > 0) receitas.push({ nome, valor: manual(nome), origem: "lançado no financeiro" });
  }
  const fixas = new Set(Object.keys(auto));
  const outras = new Map<string, number>();
  const custos = new Map<string, number>();
  let semCat = { qtd: 0, valor: 0 };
  for (const l of lan) {
    if (PASSAGEM.has(l.categoria) || fixas.has(l.categoria)) continue;
    if (SEM_CATEGORIA.has(l.categoria)) {
      semCat = { qtd: semCat.qtd + 1, valor: arred(semCat.valor + Math.abs(l.valor)) };
      continue;
    }
    const m = l.valor > 0 ? outras : custos;
    m.set(l.categoria, arred((m.get(l.categoria) ?? 0) + Math.abs(l.valor)));
  }
  for (const [nome, valor] of outras) receitas.push({ nome, valor, origem: "lançado no financeiro" });
  const itensCusto = [...custos].map(([nome, valor]) => ({ nome, valor, origem: "pago na seção locação" })).sort((a, b) => b.valor - a.valor);
  const receita = somar(receitas.map((x) => x.valor));
  const custo = somar(itensCusto.map((x) => x.valor));
  const resultado = arred(receita - custo);
  return {
    comp,
    receitas: receitas.sort((a, b) => b.valor - a.valor),
    custos: itensCusto,
    receita,
    custo,
    resultado,
    margem: receita > 0 ? arred((resultado / receita) * 100) : null,
    semCategoria: semCat,
    temSalario: custos.has("RH e folha"),
    porContrato: linhas.filter((l) => l.total > 0).sort((a, b) => b.total - a.total),
  };
}

/** Os últimos meses, do mais antigo ao atual */
export const serieLocacao = (d: Base, r: Pick<Regras, "parteSartoMulta">, comp: string, meses = 6) =>
  Array.from({ length: meses }, (_, i) => resultadoLocacao(d, r, maisComp(comp, i - meses + 1)));
