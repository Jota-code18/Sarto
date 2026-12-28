import { aluguelVigente } from "./condicoes";
import { competencia, type Dia, diasEntre, hoje, maisDias } from "./datas";
import { comDocsNoContrato } from "./docsNoChecklist";
import { alertasContrato, emLocacao, situacao, totalCobranca } from "./locacao";
import type { Base, GrupoRelatorio, Relatorio } from "./relatorioLocacao";
import type { Contrato, Regras } from "./tipos";

/**
 * Gráficos do relatório da locação (issue #64): cada barra guarda os contratos que a formam, para a
 * tela mostrar a tabela embaixo e exportar em PDF e Excel.
 */
export type Celula = string | number;
export interface ColunaGrafico {
  k: string;
  nome: string;
  tipo?: "dinheiro" | "data" | "numero";
}
export interface Fatia {
  id: string;
  nome: string;
  tom: "ok" | "atencao" | "fora" | "neutro";
  linhas: Record<string, Celula>[];
}
export interface Grafico {
  id: string;
  grupo: GrupoRelatorio;
  titulo: string;
  /** a barra mede quantos contratos ou a soma de uma coluna em reais */
  medida: "qtd" | "dinheiro";
  soma?: string;
  colunas: ColunaGrafico[];
  fatias: Fatia[];
}

export const valorFatia = (g: Grafico, f: Fatia) => (g.medida === "qtd" ? f.linhas.length : f.linhas.reduce((a, l) => a + (Number(l[g.soma ?? ""]) || 0), 0));

export function graficosLocacao(b: Base, r: Regras, comp: string = competencia(hoje()), ref: Dia = hoje()): Grafico[] {
  const contrato = new Map(b.contratos.map((k) => [k.id, k]));
  const ativos = b.contratos.filter((k) => k.status !== "encerrado" && emLocacao(k));
  const k = (id: string) => contrato.get(id);
  const base = (id: string) => ({ imovel: k(id)?.imovel ?? "Contrato não encontrado", proprietario: k(id)?.proprietario.nome ?? "", inquilino: k(id)?.inquilino.nome ?? "" });

  // ---------- Dinheiro: as cobranças do mês
  const doMes = b.cobrancas.filter((c) => c.comp === comp && !c.cancelada);
  const linhaCob = (c: (typeof doMes)[number]) => ({
    ...base(c.contratoId),
    vencimento: c.vencimento,
    valor: totalCobranca(c),
    pagoEm: c.pagoEm ?? "",
    atraso: c.pagoEm ? Math.max(0, diasEntre(c.vencimento, c.pagoEm)) : Math.max(0, diasEntre(c.vencimento, ref)),
  });
  const cobrancas: Grafico = {
    id: "cobrancas",
    grupo: "Dinheiro",
    titulo: "Cobranças do mês",
    medida: "qtd",
    colunas: [
      { k: "imovel", nome: "Imóvel" },
      { k: "inquilino", nome: "Inquilino" },
      { k: "vencimento", nome: "Vencimento", tipo: "data" },
      { k: "valor", nome: "Valor", tipo: "dinheiro" },
      { k: "pagoEm", nome: "Pago em", tipo: "data" },
      { k: "atraso", nome: "Dias de atraso", tipo: "numero" },
    ],
    fatias: [
      { id: "em_dia", nome: "Pagas em dia", tom: "ok", linhas: doMes.filter((c) => c.pagoEm && c.pagoEm <= c.vencimento).map(linhaCob) },
      { id: "pagas_atraso", nome: "Pagas com atraso", tom: "atencao", linhas: doMes.filter((c) => c.pagoEm && c.pagoEm > c.vencimento).map(linhaCob) },
      { id: "a_vencer", nome: "A vencer", tom: "neutro", linhas: doMes.filter((c) => !c.pagoEm && situacao(c, ref) !== "atrasada").map(linhaCob) },
      { id: "atrasadas", nome: "Atrasadas", tom: "fora", linhas: doMes.filter((c) => situacao(c, ref) === "atrasada").map(linhaCob) },
    ],
  };

  // ---------- Dinheiro: tudo o que está em atraso, por idade
  const atrasadas = b.cobrancas.filter((c) => situacao(c, ref) === "atrasada" && k(c.contratoId)?.status !== "encerrado");
  const linhaAtraso = (c: (typeof atrasadas)[number]) => ({
    ...base(c.contratoId),
    comp: `${c.comp.slice(5)}/${c.comp.slice(0, 4)}`,
    vencimento: c.vencimento,
    valor: totalCobranca(c),
    dias: diasEntre(c.vencimento, ref),
  });
  const idade: Grafico = {
    id: "idade",
    grupo: "Dinheiro",
    titulo: "Em atraso por idade",
    medida: "dinheiro",
    soma: "valor",
    colunas: [
      { k: "imovel", nome: "Imóvel" },
      { k: "inquilino", nome: "Inquilino" },
      { k: "comp", nome: "Mês" },
      { k: "vencimento", nome: "Vencimento", tipo: "data" },
      { k: "valor", nome: "Valor", tipo: "dinheiro" },
      { k: "dias", nome: "Dias", tipo: "numero" },
    ],
    fatias: [
      { id: "ate15", nome: "Até 15 dias", tom: "atencao", linhas: atrasadas.filter((c) => diasEntre(c.vencimento, ref) <= 15).map(linhaAtraso) },
      { id: "ate30", nome: "16 a 30 dias", tom: "fora", linhas: atrasadas.filter((c) => diasEntre(c.vencimento, ref) > 15 && diasEntre(c.vencimento, ref) <= 30).map(linhaAtraso) },
      { id: "mais30", nome: "Mais de 30 dias", tom: "fora", linhas: atrasadas.filter((c) => diasEntre(c.vencimento, ref) > 30).map(linhaAtraso) },
    ],
  };

  // ---------- Repasse: os do mês e o aluguel pago sem repasse
  const reps = b.repasses.filter((x) => x.comp === comp && x.liquido > 0);
  const linhaRep = (x: (typeof reps)[number]) => ({ ...base(x.contratoId), bruto: x.bruto, taxa: x.taxa, liquido: x.liquido, previsto: x.previsto, pagoEm: x.pagoEm ?? "" });
  const comRepasse = new Set(b.repasses.map((x) => `${x.contratoId}|${x.comp}`));
  const semRepasse = doMes.filter((c) => c.pagoEm && !comRepasse.has(`${c.contratoId}|${c.comp}`) && k(c.contratoId)?.status !== "encerrado");
  const repasses: Grafico = {
    id: "repasses",
    grupo: "Repasse",
    titulo: "Repasses do mês",
    medida: "qtd",
    colunas: [
      { k: "imovel", nome: "Imóvel" },
      { k: "proprietario", nome: "Proprietário" },
      { k: "bruto", nome: "Aluguel", tipo: "dinheiro" },
      { k: "taxa", nome: "Taxa", tipo: "dinheiro" },
      { k: "liquido", nome: "Líquido", tipo: "dinheiro" },
      { k: "previsto", nome: "Previsto", tipo: "data" },
      { k: "pagoEm", nome: "Pago em", tipo: "data" },
    ],
    fatias: [
      { id: "no_prazo", nome: "Pagos no prazo", tom: "ok", linhas: reps.filter((x) => x.status === "pago" && x.pagoEm && x.pagoEm <= x.previsto).map(linhaRep) },
      { id: "atrasados", nome: "Pagos com atraso", tom: "atencao", linhas: reps.filter((x) => x.status === "pago" && (!x.pagoEm || x.pagoEm > x.previsto)).map(linhaRep) },
      { id: "aprovar", nome: "Aprovação pendente", tom: "neutro", linhas: reps.filter((x) => x.status === "calculado").map(linhaRep) },
      { id: "enviar", nome: "Aprovados, a enviar", tom: "neutro", linhas: reps.filter((x) => x.status === "aprovado").map(linhaRep) },
      {
        id: "sem",
        nome: "Aluguel pago sem repasse",
        tom: "fora",
        linhas: semRepasse.map((c) => ({ ...base(c.contratoId), bruto: totalCobranca(c), taxa: 0, liquido: 0, previsto: "", pagoEm: "" })),
      },
    ],
  };

  // ---------- Carteira: situação de cada contrato ativo
  const alertas = new Map(ativos.map((x) => [x.id, alertasContrato(comDocsNoContrato(x, b.documentos ?? [], ref).k, [], b.contasInquilino, r, ref)]));
  const tem = (x: Contrato, tipo: string, vermelho = false) => (alertas.get(x.id) ?? []).some((a) => a.tipo === tipo && (!vermelho || a.cor === "vermelho"));
  const semSeguro = (x: Contrato) => !x.seguroVence || x.seguroVence < ref;
  const fim90 = (x: Contrato) => x.fim <= maisDias(ref, 90);
  const linhaK = (x: Contrato) => ({
    imovel: x.imovel,
    proprietario: x.proprietario.nome,
    inquilino: x.inquilino.nome,
    aluguel: aluguelVigente(x, ref),
    inicio: x.inicio,
    fim: x.fim,
  });
  const colunasK: ColunaGrafico[] = [
    { k: "imovel", nome: "Imóvel" },
    { k: "proprietario", nome: "Proprietário" },
    { k: "inquilino", nome: "Inquilino" },
    { k: "aluguel", nome: "Aluguel", tipo: "dinheiro" },
    { k: "inicio", nome: "Início", tipo: "data" },
    { k: "fim", nome: "Fim", tipo: "data" },
  ];
  const problema = (x: Contrato) => semSeguro(x) || fim90(x) || tem(x, "reajuste", true) || tem(x, "garantia");
  const carteira: Grafico = {
    id: "carteira",
    grupo: "Carteira",
    titulo: "Contratos ativos",
    medida: "qtd",
    colunas: colunasK,
    fatias: [
      { id: "em_ordem", nome: "Sem pendência", tom: "ok", linhas: ativos.filter((x) => !problema(x)).map(linhaK) },
      { id: "fim", nome: "Terminam em até 90 dias", tom: "atencao", linhas: ativos.filter(fim90).map(linhaK) },
      { id: "reajuste", nome: "Reajuste atrasado", tom: "fora", linhas: ativos.filter((x) => tem(x, "reajuste", true)).map(linhaK) },
      { id: "seguro", nome: "Sem seguro em dia", tom: "fora", linhas: ativos.filter(semSeguro).map(linhaK) },
      { id: "garantia", nome: "Garantia a vencer", tom: "atencao", linhas: ativos.filter((x) => tem(x, "garantia")).map(linhaK) },
    ],
  };
  const faixa = (min: number, max: number) => ativos.filter((x) => aluguelVigente(x, ref) >= min && aluguelVigente(x, ref) < max).map(linhaK);
  const aluguel: Grafico = {
    id: "aluguel",
    grupo: "Carteira",
    titulo: "Aluguel sob gestão por faixa",
    medida: "dinheiro",
    soma: "aluguel",
    colunas: colunasK,
    fatias: [
      { id: "f1", nome: "Até R$ 2.500", tom: "neutro", linhas: faixa(0, 2500) },
      { id: "f2", nome: "R$ 2.500 a R$ 5.000", tom: "neutro", linhas: faixa(2500, 5000) },
      { id: "f3", nome: "R$ 5.000 a R$ 10.000", tom: "neutro", linhas: faixa(5000, 10000) },
      { id: "f4", nome: "Acima de R$ 10.000", tom: "neutro", linhas: faixa(10000, Number.POSITIVE_INFINITY) },
    ],
  };
  return [cobrancas, idade, repasses, carteira, aluguel];
}

/** Fora do lugar agrupado por contrato; certos são os alugados e ativos sem nenhum ponto (o relatório só avalia esses) */
export function porContrato(rel: Relatorio, contratos: Contrato[]) {
  const grupos = new Map<string, { id: string; imovel: string; fora: number; atencao: number; itens: string[] }>();
  for (const f of rel.fora) {
    const chave = f.contratoId ?? `imovel:${f.imovel}`;
    const g = grupos.get(chave) ?? { id: chave, imovel: f.imovel, fora: 0, atencao: 0, itens: [] };
    g[f.gravidade]++;
    g.itens.push(f.texto);
    grupos.set(chave, g);
  }
  const comPonto = new Set(rel.fora.map((f) => f.contratoId).filter(Boolean));
  return {
    fora: [...grupos.values()].sort((a, b) => b.fora - a.fora || b.atencao - a.atencao || a.imovel.localeCompare(b.imovel, "pt-BR")),
    certos: contratos
      .filter((k) => k.status !== "encerrado" && emLocacao(k) && !comPonto.has(k.id))
      .map((k) => k.imovel)
      .sort((a, b) => a.localeCompare(b, "pt-BR")),
  };
}
