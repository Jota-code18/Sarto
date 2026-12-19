import { arred } from "./formato";
import type { CondicaoPlanta, Planta, PosicaoPlanta, TabelaVendas, UnidadeVenda } from "./tipos";

/**
 * A tabela de vendas montada no painel, sem planilha: os andares, os finais do andar-tipo (tipologia,
 * área, varanda, vista), o preço do m², a vaga e as condições de pagamento. Gera a mesma tabela que a
 * planilha da incorporadora daria, e o espelho não sabe a diferença.
 */

export const plantaVazia = (): Planta => ({
  versao: "",
  de: 1,
  ate: 1,
  posicoes: [],
  m2: 0,
  varandaPct: 100,
  porAndarPct: 0,
  vaga: 0,
  condicoes: [],
  precos: {},
});

export const novaPosicao = (i: number): PosicaoPlanta => ({ final: String(i).padStart(2, "0"), tipologia: "", area: 0, varanda: 0, vista: "" });

export const novaCondicao = (i: number): CondicaoPlanta => ({
  nome: `Opção ${i}`,
  tipo: "parcelado",
  entrada: 10,
  mensais: 48,
  mensaisPct: 25,
  baloes: 0,
  baloesPct: 0,
  juros: 0,
});

/** Muda a quantidade de finais por andar: acrescenta 01, 02... no fim ou tira os últimos */
export function comPosicoes(p: Planta, quantas: number): Planta {
  const n = Math.max(0, Math.min(MAX_POSICOES, Math.floor(quantas) || 0));
  const posicoes = p.posicoes.slice(0, n);
  for (let i = posicoes.length; i < n; i++) posicoes.push(novaPosicao(i + 1));
  return { ...p, posicoes };
}

/** O que sobra para a entrega no parcelado */
export const entregaPct = (c: CondicaoPlanta) => (c.tipo === "price" ? 0 : arred(100 - c.entrada - c.mensaisPct - c.baloesPct));

/** Número da unidade: andar e final, como 2301; no térreo (andar 0), só o final */
export const numeroDa = (andar: number, final: string) => `${andar || ""}${final.trim().padStart(2, "0")}`;

const pct = (v: number) => `${String(arred(v)).replace(".", ",")}%`;

/** Preço sem vaga: o escrito à mão na unidade, ou (área + parte da varanda) × m², com o acréscimo por andar */
export function precoDa(p: Planta, andar: number, x: PosicaoPlanta): number {
  const mao = p.precos[numeroDa(andar, x.final)];
  if (mao && mao > 0) return Math.round(mao);
  const area = x.area + (x.varanda * p.varandaPct) / 100;
  return Math.round(area * p.m2 * (1 + (p.porAndarPct / 100) * (andar - p.de)));
}

/** Parcela fixa pela tabela Price */
export function parcelaPrice(valor: number, parcelas: number, jurosMes: number): number {
  if (parcelas <= 0) return 0;
  const i = jurosMes / 100;
  return arred(i ? (valor * i) / (1 - (1 + i) ** -parcelas) : valor / parcelas);
}

interface Coluna {
  nome: string;
  valor: (v: number) => number;
}

/** As colunas de cada bloco de preço: o valor final e o que cada condição dá */
function colunasDa(p: Planta): Coluna[] {
  const cs = p.condicoes;
  // com a mesma entrada em todas as condições, ela vira uma coluna só, como nas tabelas das incorporadoras
  const entradaUnica = cs.length > 0 && cs.every((c) => c.entrada === cs[0].entrada) && cs[0].entrada > 0;
  const parte =
    (pc: number, vezes = 1) =>
    (v: number) =>
      arred((v * pc) / 100 / vezes);
  const colunas: Coluna[] = [{ nome: "Valor final", valor: (v) => v }];
  if (entradaUnica) colunas.push({ nome: `Entrada ${pct(cs[0].entrada)}`, valor: parte(cs[0].entrada) });
  for (const c of cs) {
    const nome = c.nome.trim();
    if (!entradaUnica && c.entrada > 0) colunas.push({ nome: `${nome} · entrada ${pct(c.entrada)}`, valor: parte(c.entrada) });
    if (c.tipo === "price") {
      colunas.push({
        nome: `${nome} · ${c.mensais}x (Price, ${pct(c.juros)} a.m.)`,
        valor: (v) => parcelaPrice((v * (100 - c.entrada)) / 100, c.mensais, c.juros),
      });
      continue;
    }
    if (c.mensais > 0 && c.mensaisPct > 0) colunas.push({ nome: `${nome} · ${c.mensais}x`, valor: parte(c.mensaisPct, c.mensais) });
    if (c.baloes > 0 && c.baloesPct > 0) colunas.push({ nome: `${nome} · ${c.baloes} ${c.baloes === 1 ? "balão" : "balões"}`, valor: parte(c.baloesPct, c.baloes) });
    const entrega = entregaPct(c);
    if (entrega > 0) colunas.push({ nome: `${nome} · entrega ${pct(entrega)}`, valor: parte(entrega) });
  }
  return colunas;
}

const MAX_POSICOES = 40;
const MAX_ANDARES = 120;

/** O que falta ou está errado; null quando dá para gerar a tabela */
export function faltaNaPlanta(p: Planta): string | null {
  if (!Number.isInteger(p.de) || !Number.isInteger(p.ate) || p.de < 0 || p.ate < p.de) return "O andar final precisa ser igual ou maior que o inicial.";
  if (p.ate - p.de + 1 > MAX_ANDARES) return `São no máximo ${MAX_ANDARES} andares.`;
  if (!p.posicoes.length) return "Diga quantas unidades tem cada andar.";
  const finais = p.posicoes.map((x) => x.final.trim());
  if (finais.some((f) => !/^\d{1,2}$/.test(f))) return "Cada final precisa ser um número de até 2 dígitos, como 01.";
  if (new Set(finais.map((f) => f.padStart(2, "0"))).size !== finais.length) return "Há finais repetidos no andar.";
  if (p.posicoes.some((x) => !(x.area > 0))) return "Preencha a área privativa de cada final.";
  if (p.posicoes.some((x) => x.varanda < 0)) return "A varanda não pode ser negativa.";
  if (p.varandaPct < 0 || p.varandaPct > 100) return "A parte da varanda que entra no preço vai de 0% a 100%.";
  if (p.porAndarPct < 0 || p.porAndarPct > 20) return "O acréscimo por andar vai de 0% a 20%.";
  if (p.vaga < 0) return "O valor da vaga não pode ser negativo.";
  if (!(p.m2 > 0)) return "Preencha o preço do m².";
  const nomes = p.condicoes.map((c) => c.nome.trim());
  if (nomes.some((n) => !n)) return "Dê um nome a cada condição de pagamento.";
  if (new Set(nomes).size !== nomes.length) return "Há condições de pagamento com o mesmo nome.";
  for (const c of p.condicoes) {
    const quem = `Na ${c.nome.trim()}`;
    if (c.entrada < 0 || c.entrada > 100) return `${quem}, a entrada vai de 0% a 100%.`;
    if (c.tipo === "price") {
      if (!Number.isInteger(c.mensais) || c.mensais < 1 || c.mensais > 600) return `${quem}, as parcelas vão de 1 a 600.`;
      if (c.juros < 0 || c.juros > 10) return `${quem}, os juros vão de 0% a 10% ao mês.`;
      if (c.entrada >= 100) return `${quem}, a entrada não deixa nada para financiar.`;
      continue;
    }
    if (!Number.isInteger(c.mensais) || !Number.isInteger(c.baloes) || c.mensais < 0 || c.baloes < 0 || c.mensais > 600 || c.baloes > 100)
      return `${quem}, a quantidade de mensais e de balões precisa ser um número inteiro.`;
    if (c.mensaisPct < 0 || c.baloesPct < 0) return `${quem}, as porcentagens não podem ser negativas.`;
    if ((c.mensaisPct > 0 && !c.mensais) || (c.baloesPct > 0 && !c.baloes)) return `${quem}, diga em quantas vezes vão as mensais e os balões.`;
    if (entregaPct(c) < 0) return `${quem}, entrada, mensais e balões passam de 100%.`;
  }
  return null;
}

/** A tabela que o espelho usa, gerada da planta. O 1º bloco é sem vaga; com valor de vaga, vem o bloco com vaga. */
export function tabelaDaPlanta(p: Planta, em: string): TabelaVendas {
  const colunas = colunasDa(p);
  const valores = (v: number) => colunas.map((c) => c.valor(v));
  const unidades: UnidadeVenda[] = [];
  for (let andar = p.de; andar <= p.ate; andar++)
    for (const x of p.posicoes) {
      const v = precoDa(p, andar, x);
      unidades.push({
        n: numeroDa(andar, x.final),
        pavimento: andar,
        tipologia: x.tipologia.trim(),
        area: x.area,
        varanda: x.varanda,
        vista: x.vista.trim(),
        precos: p.vaga > 0 ? [valores(v), valores(v + p.vaga)] : [valores(v)],
      });
    }
  const nomes = colunas.map((c) => c.nome);
  return {
    versao: p.versao.trim(),
    titulo: "",
    arquivo: "",
    importadaEm: em,
    blocos: [
      { nome: p.vaga > 0 ? "Sem vaga" : "Valores", vaga: false, colunas: nomes },
      ...(p.vaga > 0 ? [{ nome: `Com vaga (+ R$ ${Math.round(p.vaga).toLocaleString("pt-BR")})`, vaga: true, colunas: nomes }] : []),
    ],
    unidades,
  };
}

/** Preço escrito à mão numa unidade (ou, com null, de volta ao preço do m²) */
export function comPrecoDaUnidade(p: Planta, n: string, valor: number | null): Planta {
  const { [n]: _, ...resto } = p.precos;
  return { ...p, precos: valor && valor > 0 ? { ...resto, [n]: Math.round(valor) } : resto };
}
