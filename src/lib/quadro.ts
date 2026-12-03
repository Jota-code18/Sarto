import { ETAPAS_CAPTACAO } from "./comercial";
import { ETAPAS_VENDA } from "./juridico";
import { ETAPAS_CONTRATO } from "./contratacao";
import { ETAPAS_FUNIL } from "./locacao";
import type { Checklist, ColunaQuadro, ColunasDoQuadro, QuadroId } from "./tipos";

/**
 * Quadros no jeito do Trello: a equipe cria, renomeia, ordena e exclui colunas, e o card anda
 * livre entre elas. O checklist do card não mexe na posição; ele só trava o fim, que acontece
 * na última coluna.
 */
export const QUADROS: Record<QuadroId, { nome: string; finalizar: string }> = {
  captacao: { nome: "Captação", finalizar: "Registrar captação" },
  captacaoLocacao: { nome: "Captação de locação", finalizar: "Imóvel no ar" },
  contratoLocacao: { nome: "Funil de contrato de locação", finalizar: "Ativar contrato" },
  vendas: { nome: "Pós-captação", finalizar: "Venda fechada" },
  contratoVenda: { nome: "Funil de contrato de venda", finalizar: "Finalizar venda" },
};

/** Pós-captação: do anúncio à proposta. A venda fechada segue no funil de contrato de venda. */
const ANTES_DA_VENDA: ColunaQuadro[] = [
  { id: "anunciado", nome: "Anunciado" },
  { id: "visitas", nome: "Visitas" },
  { id: "proposta", nome: "Proposta" },
];

export const COLUNAS_PADRAO: Record<QuadroId, ColunaQuadro[]> = {
  captacao: ETAPAS_CAPTACAO.map((e) => ({ id: e.id, nome: e.nome })),
  captacaoLocacao: ETAPAS_FUNIL.map((e) => ({ id: e.id, nome: e.nome })),
  contratoLocacao: ETAPAS_CONTRATO.map((e) => ({ id: e.id, nome: e.nome })),
  vendas: ANTES_DA_VENDA,
  contratoVenda: ETAPAS_VENDA.map((e) => ({ id: e.id, nome: e.nome })),
};

export function colunasDe(quadros: ColunasDoQuadro[], id: QuadroId): ColunaQuadro[] {
  const q = quadros.find((x) => x.id === id);
  return q?.colunas.length ? q.colunas : COLUNAS_PADRAO[id];
}

/** Onde o card aparece: na coluna dele ou, se ela foi excluída, na primeira */
export function colunaDoCard(colunas: ColunaQuadro[], atual: string | undefined): string {
  return colunas.some((c) => c.id === atual) ? (atual as string) : (colunas[0]?.id ?? "");
}

export const naUltima = (colunas: ColunaQuadro[], atual: string | undefined) => colunas.length > 0 && colunaDoCard(colunas, atual) === colunas[colunas.length - 1].id;

const limpo = (nome: string) => nome.replace(/\s+/g, " ").trim().slice(0, 40);
const repetido = (colunas: ColunaQuadro[], nome: string, fora?: string) => colunas.some((c) => c.id !== fora && c.nome.toLowerCase() === nome.toLowerCase());

/** Coluna nova no fim. Nome vazio ou repetido não entra. */
export function incluirColuna(colunas: ColunaQuadro[], nome: string, id: string): ColunaQuadro[] {
  const n = limpo(nome);
  if (!n || repetido(colunas, n) || colunas.some((c) => c.id === id)) return colunas;
  return [...colunas, { id, nome: n }];
}

export function renomearColuna(colunas: ColunaQuadro[], id: string, nome: string): ColunaQuadro[] {
  const n = limpo(nome);
  if (!n || repetido(colunas, n, id)) return colunas;
  return colunas.map((c) => (c.id === id ? { ...c, nome: n } : c));
}

export function moverColuna(colunas: ColunaQuadro[], id: string, passo: -1 | 1): ColunaQuadro[] {
  const i = colunas.findIndex((c) => c.id === id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= colunas.length) return colunas;
  const nova = [...colunas];
  [nova[i], nova[j]] = [nova[j], nova[i]];
  return nova;
}

/** O quadro nunca fica sem coluna: a última não sai */
export function excluirColuna(colunas: ColunaQuadro[], id: string): ColunaQuadro[] {
  if (colunas.length <= 1) return colunas;
  return colunas.filter((c) => c.id !== id);
}

/** Itens do checklist ainda abertos, pelo nome */
export function abertos(grupos: { itens: { id: string; nome: string }[] }[], check: Checklist): string[] {
  return grupos.flatMap((g) => g.itens.filter((i) => !check[i.id]).map((i) => i.nome));
}

/** O botão de finalizar: só na última coluna e com nada faltando */
export function finalizar(colunas: ColunaQuadro[], atual: string | undefined, falta: string[]): { mostra: boolean; pode: boolean } {
  const mostra = naUltima(colunas, atual);
  return { mostra, pode: mostra && falta.length === 0 };
}
