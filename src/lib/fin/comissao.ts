import { type Dia, maisMeses } from "../datas";
import { situacaoReserva, valorFinal } from "../reservas";
import type { Empreendimento, RegraComissao, ReservaLancamento } from "../tipos";
import { centavos, dividir } from "./dinheiro";
import type { Titulo } from "./tipos";

/**
 * Comissão dos lançamentos (regras da Sarto, 19/12/2026): 5% do preço da unidade, com a vaga quando tem, paga
 * pela incorporadora depois da promessa assinada; 60% do corretor, 10% do gestor e 30% da Sarto. Se o cliente
 * parcela a entrada, ela vem uma parte por parcela, e corretor e gestor recebem quando a Sarto recebe.
 *
 * Tudo nasce junto no financeiro, com os percentuais do dia: um título a receber por parcela e os repasses
 * dele. O repasse aponta para o título a receber (origem "comissao") e fica travado até ele ser quitado.
 */
export const COMISSAO_PADRAO: RegraComissao = { pct: 5, corretor: 60, gestor: 10 };
/** quem recebe a parte da gestão, como na comissão das outras vendas */
const GESTOR = "Igor";
export const MAX_VEZES = 60;

const DA_RESERVA = "reserva";
const DA_COMISSAO = "comissao";
export const ORIGENS_COMISSAO = [DA_RESERVA, DA_COMISSAO];
const CONTA_RECEITA = "comissao-venda-lancamento";
const CONTA_CORRETOR = "comissoes-corretores-venda";
const CONTA_GESTOR = "comissao-gestao";

export const regraDa = (e: Pick<Empreendimento, "comissao">): RegraComissao => ({ ...COMISSAO_PADRAO, ...e.comissao });

/** O que está errado nos percentuais do cadastro */
export function erroDaRegra({ pct, corretor, gestor }: RegraComissao): string | null {
  if (![pct, corretor, gestor].every((v) => Number.isFinite(v) && v >= 0)) return "Confira os percentuais da comissão.";
  if (pct <= 0 || pct > 100) return "A comissão precisa ser maior que 0% e de até 100% do preço.";
  if (corretor + gestor > 100) return "Corretor e gestor somam mais de 100% da comissão.";
  return null;
}

/** Valores em centavos */
export interface Divisao {
  total: number;
  corretor: number;
  gestor: number;
  sarto: number;
}

/** A comissão da reserva, sobre o preço guardado nela; na venda com desconto, sobre o preço com desconto */
export function comissaoDa(r: Pick<ReservaLancamento, "colunas" | "valores" | "desconto">, regra: RegraComissao): Divisao {
  const total = erroDaRegra(regra) ? 0 : Math.round((centavos(valorFinal(r)) * regra.pct) / 100);
  if (total <= 0) return { total: 0, corretor: 0, gestor: 0, sarto: 0 };
  const [corretor, gestor, sarto] = dividir(total, [regra.corretor, regra.gestor, 100 - regra.corretor - regra.gestor]);
  return { total, corretor, gestor, sarto };
}

export interface ParcelaComissao extends Divisao {
  vencimento: Dia;
}

/** Uma parte por parcela da entrada, uma por mês; cada um recebe a soma exata do que é dele */
export function parcelasDaComissao(d: Divisao, vezes: number, primeiro: Dia): ParcelaComissao[] {
  const iguais = Array.from({ length: vezes }, () => 1);
  const [total, corretor, gestor] = [d.total, d.corretor, d.gestor].map((v) => dividir(v, iguais));
  return iguais.map((_, i) => ({ vencimento: maisMeses(primeiro, i), total: total[i], corretor: corretor[i], gestor: gestor[i], sarto: total[i] - corretor[i] - gestor[i] }));
}

const daReserva = (reservaId: string, titulos: readonly Titulo[]) => titulos.filter((t) => t.origem?.tipo === DA_RESERVA && t.origem.id === reservaId);

export interface VendaLancada {
  reserva: ReservaLancamento;
  empreendimento: Empreendimento;
  corretor: { id: string; nome: string } | null;
}

/** O que impede de lançar a comissão. A tela mostra e o servidor confere de novo */
export function impedeComissao({ reserva, empreendimento, corretor }: VendaLancada, titulos: readonly Titulo[]): string | null {
  // a hora não importa aqui: só o bloqueio depende dela, e bloqueio não tem promessa
  if (situacaoReserva(reserva, "") !== "promessa") return "A comissão entra depois que o cliente assina a promessa de compra e venda.";
  if (!corretor) return "Escolha o corretor da venda na ficha e salve a reserva.";
  const erro = erroDaRegra(regraDa(empreendimento));
  if (erro) return `${erro} Ajuste em Editar cadastro, no card do lançamento.`;
  if (comissaoDa(reserva, regraDa(empreendimento)).total < MAX_VEZES) return "A reserva está sem o valor da unidade.";
  if (daReserva(reserva.id, titulos).some((t) => t.situacao !== "cancelado")) return "A comissão desta reserva já está no financeiro.";
  return null;
}

/**
 * Os títulos da comissão, prontos para gravar. O id é fixo por reserva, vez e parcela: dois envios juntos dão os
 * mesmos ids, e o banco só aceita um. Depois de cancelada, a comissão lançada de novo é outra vez.
 */
export function titulosDaComissao(x: VendaLancada & { corretor: { id: string; nome: string } }, vezes: number, primeiro: Dia, titulos: readonly Titulo[]): Titulo[] {
  const { reserva: r, empreendimento: e, corretor } = x;
  const vez = 1 + Math.max(0, ...daReserva(r.id, titulos).map((t) => Number(t.id.split(":")[2]) || 0));
  return parcelasDaComissao(comissaoDa(r, regraDa(e)), vezes, primeiro).flatMap((p, i) => {
    const qual = `${vezes > 1 ? ` ${i + 1}/${vezes}` : ""}: unidade ${r.unidade}, ${e.nome}`;
    const base = { area: "vendas" as const, vencimento: p.vencimento, competencia: p.vencimento.slice(0, 7), situacao: "aberto" as const };
    const receber: Titulo = {
      ...base,
      id: `com:${r.id}:${vez}:${i + 1}`,
      lado: "receber",
      descricao: `Comissão${qual}`.slice(0, 200),
      quem: { nome: (e.incorporadora || e.nome).slice(0, 120) },
      valor: p.total,
      partes: [{ contaId: CONTA_RECEITA, valor: p.total }],
      origem: { tipo: DA_RESERVA, id: r.id },
    };
    const repasse = (papel: "corretor" | "gestor", nome: string, valor: number, contaId: string): Titulo => ({
      ...base,
      id: `${receber.id}:${papel}`,
      lado: "pagar",
      descricao: `Repasse ao ${papel}${qual}`.slice(0, 200),
      quem: { nome: nome.slice(0, 120) },
      valor,
      partes: [{ contaId, valor }],
      origem: { tipo: DA_COMISSAO, id: receber.id },
      ...(papel === "corretor" ? { vinculos: [{ tipo: "corretor" as const, id: corretor.id }] } : {}),
    });
    return [receber, repasse("corretor", corretor.nome, p.corretor, CONTA_CORRETOR), repasse("gestor", GESTOR, p.gestor, CONTA_GESTOR)].filter((t) => t.valor > 0);
  });
}

/** O título é a comissão que a incorporadora paga? */
export const ehComissao = (t: Pick<Titulo, "origem">) => t.origem?.tipo === DA_RESERVA;
export const repassesDa = (receberId: string, titulos: readonly Titulo[]) => titulos.filter((t) => t.origem?.tipo === DA_COMISSAO && t.origem.id === receberId);

/** Os repasses que ainda esperam a parte da incorporadora entrar: ninguém aprova nem paga antes */
export function esperamComissao(titulos: readonly Titulo[]): Set<string> {
  const quitados = new Set(titulos.filter((t) => ehComissao(t) && t.situacao === "quitado").map((t) => t.id));
  return new Set(titulos.filter((t) => t.situacao === "aberto" && t.origem?.tipo === DA_COMISSAO && !quitados.has(t.origem.id)).map((t) => t.id));
}

export interface ComissaoLancada {
  vencimento: Dia;
  valor: number;
  recebida: boolean;
  repasses: { papel: "corretor" | "gestor"; nome: string; valor: number; pago: boolean }[];
}

/** O que a tela do lançamento mostra de cada reserva, na ordem em que vence; o que foi cancelado fica de fora */
export function comissoesLancadas(titulos: readonly Titulo[]): Record<string, ComissaoLancada[]> {
  const vivos = titulos.filter((t) => t.situacao !== "cancelado");
  const saida: Record<string, ComissaoLancada[]> = {};
  for (const t of vivos.filter(ehComissao).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.id.localeCompare(b.id))) {
    const r = t.origem?.id ?? "";
    saida[r] = [
      ...(saida[r] ?? []),
      {
        vencimento: t.vencimento,
        valor: t.valor,
        recebida: t.situacao === "quitado",
        repasses: repassesDa(t.id, vivos).map((x) => ({
          papel: x.partes[0]?.contaId === CONTA_GESTOR ? ("gestor" as const) : ("corretor" as const),
          nome: x.quem?.nome ?? "",
          valor: x.valor,
          pago: x.situacao === "quitado",
        })),
      },
    ];
  }
  return saida;
}

/** A tela do lançamento recebe isto da rota /api/financeiro/comissao */
export interface Comissoes {
  reservas: Record<string, ComissaoLancada[]>;
  podeCancelar: boolean;
}
