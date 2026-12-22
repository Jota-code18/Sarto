import { type Dia, hojeNoBrasil, maisDias } from "./datas";
import { type ComissaoLancada, comissaoDa, regraDa } from "./fin/comissao";
import { avisoDoRegistro, bloqueadaAte, comprovanteAte, ocupa, promessaAte, type SituacaoReserva, situacaoReserva, valorFinal } from "./reservas";
import type { Empreendimento, ReservaLancamento } from "./tipos";

/** O painel de um lançamento: em que pé estão as reservas da Sarto, a comissão e os prazos da semana */

const ETAPAS: SituacaoReserva[] = ["bloqueada", "vencida", "confirmada", "paga", "promessa"];

/** Valores em centavos */
interface Comissao {
  /** das reservas que ainda não têm a comissão no financeiro */
  prevista: number;
  /** lançada, à espera da incorporadora */
  aReceber: number;
  recebida: number;
}
interface LinhaCorretor extends Comissao {
  id: string;
  nome: string;
  reservas: number;
  /** em reais, como na tabela */
  vgv: number;
  /** a parte dele que já entrou na Sarto e ainda não foi paga a ele */
  aPagar: number;
}
export interface ResultadoLancamento {
  etapas: { situacao: SituacaoReserva; reservas: number; vgv: number }[];
  vgv: number;
  comissao: Comissao;
  /** a parte da Sarto, depois do corretor e do gestor */
  sarto: Comissao;
  corretores: LinhaCorretor[];
}

const zero = (): Comissao => ({ prevista: 0, aReceber: 0, recebida: 0 });
const SEM_CORRETOR = "Sem corretor na ficha";

/** Fila e encerradas ficam de fora, menos a comissão que já entrou no financeiro: ela é da Sarto do mesmo jeito */
export function resultadoDoLancamento(
  e: Empreendimento,
  todas: readonly ReservaLancamento[],
  corretores: readonly { id: string; nome: string }[],
  lancadas: Record<string, ComissaoLancada[]>,
  agora: string,
): ResultadoLancamento {
  const daqui = todas.filter((r) => r.empreendimento === e.id);
  const ativas = daqui.filter((r) => ocupa(r) !== null);
  const regra = regraDa(e);
  const comissao = zero();
  const sarto = zero();
  const linhas = new Map<string, LinhaCorretor>();
  const linhaDe = (id: string) => {
    const l = linhas.get(id) ?? { ...zero(), id, nome: corretores.find((c) => c.id === id)?.nome ?? SEM_CORRETOR, reservas: 0, vgv: 0, aPagar: 0 };
    linhas.set(id, l);
    return l;
  };
  for (const r of daqui) {
    const parcelas = lancadas[r.id] ?? [];
    const ativa = ocupa(r) !== null;
    if (!ativa && !parcelas.length) continue;
    const l = linhaDe(r.corretorId ?? "");
    if (ativa) {
      l.reservas += 1;
      l.vgv += valorFinal(r);
    }
    if (!parcelas.length) {
      const d = comissaoDa(r, regra);
      comissao.prevista += d.total;
      sarto.prevista += d.sarto;
      l.prevista += d.corretor;
    }
    for (const p of parcelas) {
      const campo = p.recebida ? "recebida" : "aReceber";
      const doCorretor = p.repasses.filter((x) => x.papel === "corretor");
      comissao[campo] += p.valor;
      sarto[campo] += p.valor - p.repasses.reduce((s, x) => s + x.valor, 0);
      l[campo] += doCorretor.reduce((s, x) => s + x.valor, 0);
      if (p.recebida) l.aPagar += doCorretor.filter((x) => !x.pago).reduce((s, x) => s + x.valor, 0);
    }
  }
  return {
    etapas: ETAPAS.map((situacao) => {
      const rs = ativas.filter((r) => situacaoReserva(r, agora) === situacao);
      return { situacao, reservas: rs.length, vgv: rs.reduce((s, r) => s + valorFinal(r), 0) };
    }).filter((x) => x.reservas),
    vgv: ativas.reduce((s, r) => s + valorFinal(r), 0),
    comissao,
    sarto,
    corretores: [...linhas.values()].sort((a, b) => b.vgv - a.vgv || a.nome.localeCompare(b.nome, "pt-BR")),
  };
}

export interface PrazoLancamento {
  id: string;
  dia: Dia;
  texto: string;
  /** a reserva a abrir; o registro é do lançamento inteiro */
  reserva?: string;
}
const SEMANA = 7;

/** O que vence até daqui a 7 dias, e o que já venceu, do mais antigo ao mais novo */
export function prazosDaSemana(e: Empreendimento, todas: readonly ReservaLancamento[], lancadas: Record<string, ComissaoLancada[]>, agora: string, hoje: Dia): PrazoLancamento[] {
  const dia = (iso: string) => hojeNoBrasil(new Date(iso));
  const daqui = todas.filter((r) => r.empreendimento === e.id);
  const ativas = daqui.filter((r) => ocupa(r) !== null);
  const p: PrazoLancamento[] = [];
  for (const r of ativas) {
    const s = situacaoReserva(r, agora);
    const quem = `unidade ${r.unidade}, ${r.cliente}`;
    if (s === "bloqueada" || s === "vencida") p.push({ id: `blo${r.id}`, dia: dia(bloqueadaAte(r)), texto: `Fim do bloqueio: ${quem}`, reserva: r.id });
    if (s === "confirmada" && r.confirmada) p.push({ id: `pag${r.id}`, dia: dia(comprovanteAte(r.confirmada.em)), texto: `Comprovante do pagamento: ${quem}`, reserva: r.id });
    const ate = promessaAte(r, e);
    if (ate) p.push({ id: `pro${r.id}`, dia: ate, texto: `Assinatura da promessa: ${quem}`, reserva: r.id });
  }
  for (const r of daqui)
    for (const [i, c] of (lancadas[r.id] ?? []).entries())
      if (!c.recebida) p.push({ id: `com${r.id}${i}`, dia: c.vencimento, texto: `Comissão a receber: unidade ${r.unidade}`, reserva: r.id });
  if (e.registroAte && ativas.length && avisoDoRegistro(e, hoje)) p.push({ id: "registro", dia: e.registroAte, texto: "Registro da incorporação" });
  const ate = maisDias(hoje, SEMANA);
  return p.filter((x) => x.dia <= ate).sort((a, b) => a.dia.localeCompare(b.dia) || a.texto.localeCompare(b.texto, "pt-BR"));
}
