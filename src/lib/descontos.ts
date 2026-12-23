import { arred, num } from "./formato";
import type { DescontoReserva, DescontosLancamento } from "./tipos";

/**
 * Condições com desconto de um lançamento: quem paga à vista, em poucas parcelas ou adianta parte do preço. São
 * da incorporadora e entram pelo cadastro ou pelo site dela. A Sarto não dá desconto fora destas condições.
 */

export const pctTexto = (v: number) => `${num(v, Number.isInteger(v) ? 0 : 2)}%`;

/** O preço com o desconto, em reais e centavos */
export const comDesconto = (preco: number, pct = 0) => (pct > 0 ? arred((preco * (100 - pct)) / 100) : preco);

/** As condições preenchidas no cadastro, com o nome que aparece como opção na reserva */
export function condicoesComDesconto(d: DescontosLancamento | undefined): DescontoReserva[] {
  const lista: DescontoReserva[] = [];
  if (d?.vista) lista.push({ nome: "À vista", tipo: "vista", pct: d.vista });
  if (d?.parcelas && d.vezes) lista.push({ nome: `Em ${d.vezes} parcelas`, tipo: "parcelas", pct: d.parcelas, vezes: d.vezes, ...(d.semCorrecao ? { semCorrecao: true } : {}) });
  if (d?.fluxo && d.parte) lista.push({ nome: `Fluxo de ${pctTexto(d.parte)} à vista`, tipo: "fluxo", pct: d.fluxo, parte: d.parte });
  return lista;
}

/** Desconto acima disto é quase sempre erro de digitação */
const MAIOR = 50;

/** O que está errado nos descontos do cadastro */
export function erroDosDescontos(d: DescontosLancamento | undefined): string | null {
  if (!d) return null;
  if ([d.vista, d.parcelas, d.fluxo].some((v) => v !== undefined && !(v >= 0 && v <= MAIOR))) return `O desconto precisa ficar entre 0% e ${MAIOR}%.`;
  if (d.parcelas && !(Number.isInteger(d.vezes) && (d.vezes ?? 0) >= 2 && (d.vezes ?? 0) <= 120)) return "Diga em quantas parcelas o desconto vale, de 2 a 120.";
  if (d.fluxo && !((d.parte ?? 0) > 0 && (d.parte ?? 0) < 100)) return "Diga quanto do preço é pago à vista, entre 1% e 99%.";
  return null;
}

/** As duas listas dão as mesmas condições? */
export const mesmosDescontos = (a: DescontosLancamento | undefined, b: DescontosLancamento | undefined) =>
  JSON.stringify(condicoesComDesconto(a)) === JSON.stringify(condicoesComDesconto(b));
