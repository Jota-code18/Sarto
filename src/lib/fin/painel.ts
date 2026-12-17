import { competencia, type Dia, maisComp, maisDias } from "../datas";
import { titulosAGerar } from "./compromissos";
import { type Caixa, entrouSaiu, type MesPrevisto, previsao, type Resultado, resultadoDoMes, saldos, type Vencimentos, venceNoMes } from "./mes";
import { ehBanco } from "./plano";
import type { Area, Compromisso, Conta, Evento, Natureza, Titulo, TipoConta } from "./tipos";

/**
 * O que a tela do mês recebe da rota /api/financeiro: as quatro visões já calculadas no servidor,
 * só com as áreas que a pessoa vê. Bancos, saldos e o "entrou e saiu" só para quem vê tudo.
 */

export interface Livro {
  contas: Conta[];
  titulos: Titulo[];
  eventos: Evento[];
  compromissos: Compromisso[];
  fechadoAte?: string;
}

export interface Acesso {
  areas: Area[];
  veTudo: boolean;
  /** áreas em que a pessoa aprova conta a pagar */
  aprova: Area[];
}

interface Categoria {
  id: string;
  nome: string;
  natureza: Natureza;
  grupo: string;
}

interface Banco {
  id: string;
  nome: string;
  tipo: TipoConta;
  saldo: number;
}

export interface PainelMes extends Acesso {
  mes: string;
  hoje: Dia;
  fechadoAte?: string;
  categorias: Categoria[];
  bancos: Banco[];
  caixa: Caixa | null;
  vence: Vencimentos;
  resultado: Resultado;
  previsao: MesPrevisto[] | null;
  compromissos: Compromisso[];
}

const MESES_PREVISTOS = 6;
const ultimoDia = (mes: string): Dia => maisDias(`${maisComp(mes, 1)}-01`, -1);
const DINHEIRO: TipoConta[] = ["banco", "cartao", "emprestimo"];

/**
 * Os títulos que faltam nascer dos compromissos até o fim do mês pedido, nunca depois do mês de
 * hoje: olhar 2027 não cria conta de 2027. O id da vez é fixo, então gerar de novo não duplica.
 */
export function titulosDoMes(compromissos: Compromisso[], titulos: Titulo[], mes: string, hoje: Dia): Titulo[] {
  const ate = ultimoDia(mes < competencia(hoje) ? mes : competencia(hoje));
  return titulosAGerar(compromissos, titulos, ate);
}

export function montarMes(l: Livro, mes: string, hoje: Dia, a: Acesso): PainelMes {
  const daArea = <T extends { area: Area }>(xs: T[]) => (a.veTudo ? xs : xs.filter((x) => a.areas.includes(x.area)));
  const titulos = daArea(l.titulos);
  const eventos = daArea(l.eventos);
  const compromissos = daArea(l.compromissos);
  const ativas = l.contas.filter((c) => c.ativa);
  const categorias = ativas.filter((c) => c.tipo === "comum" || c.tipo === "terceiros").map(({ id, nome, natureza, grupo }) => ({ id, nome, natureza, grupo }));
  const saldoHoje = a.veTudo ? saldos(l.eventos, l.contas, hoje) : new Map<string, number>();
  const bancos = a.veTudo ? ativas.filter((c) => DINHEIRO.includes(c.tipo)).map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, saldo: saldoHoje.get(c.id) ?? 0 })) : [];
  const emCaixa = bancos.filter((b) => ehBanco(b)).reduce((s, b) => s + b.saldo, 0);
  return {
    ...a,
    mes,
    hoje,
    ...(l.fechadoAte ? { fechadoAte: l.fechadoAte } : {}),
    categorias,
    bancos,
    caixa: a.veTudo ? entrouSaiu(l.eventos, l.contas, mes) : null,
    vence: venceNoMes(titulos, mes),
    resultado: resultadoDoMes(eventos, titulos, l.contas, mes, l.fechadoAte),
    previsao: a.veTudo ? previsao(l.compromissos, l.titulos, emCaixa, competencia(hoje), MESES_PREVISTOS) : null,
    compromissos,
  };
}
