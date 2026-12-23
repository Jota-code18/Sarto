import { type Dia, diasEntre, maisDias } from "./datas";
import type { SituacaoAoVivo } from "./espelho";
import type { TabelaVendas } from "./tipos";

/**
 * Ritmo de vendas de um lançamento: uma leitura do site por dia, guardada pela rotina da noite, comparada com a de
 * agora. Conta o prédio inteiro, não só o que a Sarto reservou.
 */
export interface LeituraDoDia {
  dia: Dia;
  /** as unidades reservadas ou vendidas */
  ocupadas: string[];
  /** quantas vagas estavam ocupadas */
  vagas: number;
}

/** Unidade indisponível não conta: a incorporadora pode ter segurado, sem vender */
export const ocupadasDe = (s: Pick<SituacaoAoVivo, "unidades">): string[] =>
  Object.entries(s.unidades)
    .filter(([, x]) => x === "reservada" || x === "vendida")
    .map(([n]) => n)
    .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));

export interface Ritmo {
  /** o dia da leitura com que se compara */
  desde: Dia;
  dias: number;
  sairam: string[];
  /** estavam ocupadas e voltaram a ficar livres */
  voltaram: string[];
  /** unidades por semana, já descontadas as que voltaram */
  porSemana: number;
  /** em quantas semanas as livres acabam neste ritmo; null com menos de uma semana de leitura ou sem saída */
  semanas: number | null;
  tipologias: { nome: string; livresAntes: number; sairam: number }[];
  /** quantas estavam ocupadas em cada leitura do período, da mais antiga à de agora */
  linha: { dia: Dia; ocupadas: number }[];
}

/** Compara a leitura de agora com a mais antiga dos últimos `janela` dias. Null: ainda não há leitura de outro dia */
export function ritmoDe(leituras: readonly LeituraDoDia[], tabela: Pick<TabelaVendas, "unidades">, agora: LeituraDoDia, janela: number): Ritmo | null {
  const doPeriodo = leituras.filter((l) => l.dia < agora.dia && l.dia >= maisDias(agora.dia, -janela)).sort((a, b) => a.dia.localeCompare(b.dia));
  const [base] = doPeriodo;
  if (!base) return null;
  // unidade que saiu da tabela não entra na conta
  const unidades = tabela.unidades;
  const antes = new Set(base.ocupadas);
  const hoje = new Set(agora.ocupadas);
  const sairam = unidades.filter((u) => hoje.has(u.n) && !antes.has(u.n));
  const voltaram = unidades.filter((u) => antes.has(u.n) && !hoje.has(u.n));
  const dias = diasEntre(base.dia, agora.dia);
  const porSemana = ((sairam.length - voltaram.length) / dias) * 7;
  const livres = unidades.filter((u) => !hoje.has(u.n)).length;
  const nomes = [...new Set(unidades.map((u) => u.tipologia || "Sem tipologia"))];
  const da = (lista: typeof unidades, nome: string) => lista.filter((u) => (u.tipologia || "Sem tipologia") === nome).length;
  const naTabela = new Set(unidades.map((u) => u.n));
  return {
    desde: base.dia,
    dias,
    sairam: sairam.map((u) => u.n),
    voltaram: voltaram.map((u) => u.n),
    porSemana,
    semanas: dias >= 7 && porSemana > 0 ? Math.ceil(livres / porSemana) : null,
    tipologias: nomes
      .map((nome) => ({
        nome,
        livresAntes: da(
          unidades.filter((u) => !antes.has(u.n)),
          nome,
        ),
        sairam: da(sairam, nome),
      }))
      .sort((a, b) => b.sairam / (b.livresAntes || 1) - a.sairam / (a.livresAntes || 1) || a.nome.localeCompare(b.nome)),
    linha: [...doPeriodo, agora].map((l) => ({ dia: l.dia, ocupadas: l.ocupadas.filter((n) => naTabela.has(n)).length })),
  };
}
